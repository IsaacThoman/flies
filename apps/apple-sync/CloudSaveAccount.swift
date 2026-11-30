import CloudKit
import Foundation

@MainActor
final class CloudSaveAccount {
  struct Document: Codable, Equatable {
    let value: String
    let version: String?
    let fields: Data?
    let asset: String?
    let at: Date?
  }

  struct Pending: Codable, Equatable {
    enum Block: String, Codable { case conflict, quota, missingAsset, rejected }
    let value: String
    let id: String
    var base: String?
    let asset: String?
    var assetReady: Bool
    var block: Block?
  }

  struct Cache: Codable, Equatable {
    var documents: [String: Document] = [:]
    var pending: [String: Pending] = [:]
    var retiredAssets: Set<String> = []
    var engineState: Data?
    var zoneReset = false
    var recovery: [String: Recovery] = [:]
  }

  struct Recovery: Codable, Equatable {
    let value: String
    let epoch: UInt64
    let grant: String?
    let order: UInt64
  }

  let identity: String
  let replica: String
  let zone: CKRecordZone.ID
  let assetZone: CKRecordZone.ID
  let directory: URL
  var sending: [String: Pending] = [:]
  var lostEngineChanges = false
  var retryAfter: ContinuousClock.Instant?
  private(set) var cache: Cache

  init(identity: String, replica: String) throws {
    self.identity = identity
    self.replica = replica
    // CloudKit scopes these zones to the private user. A stale operation also uses
    // the old user's distinct zone name even before the account event is delivered.
    let suffix = String(identity.prefix(24))
    zone = .init(zoneName: "FliesV1-" + suffix, ownerName: CKCurrentUserDefaultName)
    assetZone = .init(zoneName: "FliesAssetsV1-" + suffix, ownerName: CKCurrentUserDefaultName)
    #if os(tvOS)
      let location = FileManager.SearchPathDirectory.cachesDirectory
    #else
      let location = FileManager.SearchPathDirectory.applicationSupportDirectory
    #endif
    let root = try FileManager.default.url(for: location, in: .userDomainMask, appropriateFor: nil, create: true)
    directory = root.appendingPathComponent("FliesCloudV1", isDirectory: true).appendingPathComponent(
      identity, isDirectory: true)
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    var excluded = directory
    var resources = URLResourceValues()
    resources.isExcludedFromBackup = true
    try? excluded.setResourceValues(resources)
    let file = directory.appendingPathComponent("cache.json")
    do { cache = try JSONDecoder().decode(Cache.self, from: Data(contentsOf: file)) } catch let error as CocoaError
      where error.code == .fileReadNoSuchFile
    { cache = Cache() }
    removeUnusedAssetFiles()
  }

  func id(_ name: String) -> CKRecord.ID { .init(recordName: name, zoneID: zone) }
  func assetID(_ name: String) -> CKRecord.ID { .init(recordName: name, zoneID: assetZone) }
  func stagedFile(_ name: String) -> URL { directory.appendingPathComponent(name + ".jpg") }

  func commit(_ next: Cache) throws {
    if next == cache { return }
    let data = try JSONEncoder().encode(next)
    // Bound the account cache independently of the amount of media staged for CloudKit.
    guard data.count <= 24 * 1024 * 1024 else { throw SaveError.quota }
    try data.write(to: directory.appendingPathComponent("cache.json"), options: .atomic)
    let queueChanged = cache.pending != next.pending
    cache = next
    if queueChanged { removeUnusedAssetFiles() }
  }

  func removeUnusedAssetFiles() {
    let used = Set(cache.pending.values.compactMap(\.asset)).union(sending.values.compactMap(\.asset))
    guard let files = try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)
    else { return }
    for file in files
    where file.pathExtension == "jpg" && !used.contains(file.deletingPathExtension().lastPathComponent) {
      try? FileManager.default.removeItem(at: file)
    }
  }

  func makeRecord(_ key: SaveKey, pending: Pending) -> CKRecord? {
    guard cache.documents[key.raw]?.version == pending.base else { return nil }
    let record: CKRecord
    if let fields = cache.documents[key.raw]?.fields {
      guard let reader = try? NSKeyedUnarchiver(forReadingFrom: fields) else { return nil }
      reader.requiresSecureCoding = true
      defer { reader.finishDecoding() }
      guard let decoded = CKRecord(coder: reader) else { return nil }
      record = decoded
    } else {
      record = CKRecord(recordType: key.kind.rawValue, recordID: id(key.raw))
    }
    record["payload"] = pending.value
    record["mutation"] = pending.id
    record["image"] = pending.asset
    return record
  }

  func apply(_ record: CKRecord, to next: inout Cache) -> Bool {
    guard record.recordID.zoneID == zone,
      let key = SaveKey(record.recordID.recordName), record.recordType == key.kind.rawValue,
      let value = record["payload"] as? String, value.utf8.count <= key.valueLimit,
      let revision = record.recordChangeTag
    else { return false }
    let old = next.documents[key.raw]
    if let oldDate = old?.at, let date = record.modificationDate, date < oldDate { return false }
    let ownMutation = record["mutation"] as? String
    let archive = NSKeyedArchiver(requiringSecureCoding: true)
    record.encodeSystemFields(with: archive)
    archive.finishEncoding()
    let asset = record["image"] as? String
    let safeAsset = asset.flatMap { Self.validAssetReference($0) ? $0 : nil }
    if old?.asset != safeAsset, let previous = old?.asset { next.retiredAssets.insert(previous) }
    if old?.version != revision {
      next.documents[key.raw] = .init(
        value: value, version: revision, fields: archive.encodedData,
        asset: safeAsset, at: record.modificationDate)
    }
    if key.kind == .fly, let recovery = next.recovery[key.raw], let payload = CloudSave.object(recovery.value),
      CloudSave.matchesCheckpoint(payload, authority: value)
    {
      next.recovery.removeValue(forKey: key.raw)
    }
    if var pending = next.pending[key.raw] {
      if pending.id == ownMutation {
        next.pending.removeValue(forKey: key.raw)
      } else if let sent = sending[key.raw], sent.id == ownMutation, pending.base == sent.base, pending.block == nil {
        pending.base = revision
        next.pending[key.raw] = pending
      } else if pending.base != revision, pending.block == nil {
        pending.block = .conflict
        next.pending[key.raw] = pending
      }
    }
    return old?.version != revision
  }

  static func validAssetReference(_ value: String) -> Bool {
    value.hasPrefix("Image-") && UUID(uuidString: String(value.dropFirst(6))) != nil
  }
}
