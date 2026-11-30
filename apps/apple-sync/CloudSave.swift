import CloudKit
import CryptoKit
import Foundation
import ImageIO
import UniformTypeIdentifiers

struct SaveRequest: Decodable {
  struct Change: Decodable {
    let key: String
    let value: String
    let asset: String?
    let version: String?
    let versionSpecified: Bool

    private enum CodingKeys: String, CodingKey { case key, value, asset, version }

    init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      key = try values.decode(String.self, forKey: .key)
      value = try values.decode(String.self, forKey: .value)
      asset = try values.decodeIfPresent(String.self, forKey: .asset)
      version = try values.decodeIfPresent(String.self, forKey: .version)
      versionSpecified = values.contains(.version)
    }
  }

  let op: String
  let active: Bool?
  let replica: String?
  let keys: [String]?
  let changes: [Change]?
  let key: String?
  let value: String?
  let epoch: UInt64?
  let grant: String?
}

enum SaveError: String, Error {
  case invalid, account, offline, conflict, storage, quota, service

  static func from(_ error: any Error) -> Self {
    if let error = error as? Self { return error }
    guard let error = error as? CKError else { return .storage }
    switch error.code {
    case .partialFailure:
      return error.partialErrorsByItemID?.values.compactMap { failure -> SaveError? in
        guard (failure as? CKError)?.code != .batchRequestFailed else { return nil }
        return SaveError.from(failure)
      }.first ?? .service
    case .networkUnavailable, .networkFailure, .serviceUnavailable, .requestRateLimited, .zoneBusy, .operationCancelled:
      return .offline
    case .notAuthenticated, .accountTemporarilyUnavailable: return .account
    case .serverRecordChanged, .batchRequestFailed, .unknownItem, .zoneNotFound, .userDeletedZone: return .conflict
    case .quotaExceeded, .limitExceeded: return .quota
    default: return .service
    }
  }

  static func retryInterval(_ error: any Error) -> Double? {
    guard let error = error as? CKError else { return nil }
    if let interval = error.retryAfterSeconds, interval.isFinite, interval > 0 { return interval }
    return error.partialErrorsByItemID?.values.compactMap(retryInterval).max()
  }
}

struct SaveKey {
  enum Kind: String {
    case roster = "Roster"
    case fly = "Fly"
    case notebook = "Notebook"
    case build = "Build"
    case album = "AlbumEntry"
    case pref = "Pref"
  }
  let kind: Kind
  let raw: String

  var isAuthority: Bool { kind == .fly || kind == .roster }
  var valueLimit: Int {
    switch kind {
    case .fly, .notebook: 256 * 1024
    case .build: 64 * 1024
    case .roster, .album: 8 * 1024
    case .pref: 2 * 1024
    }
  }

  static let preferences = ["pace", "hints", "place"]

  init?(_ raw: String) {
    let parts = raw.split(separator: ":", omittingEmptySubsequences: false)
    guard parts.count >= 2, let kind = Kind(rawValue: String(parts[0])) else { return nil }
    let id = parts[1]
    switch kind {
    case .roster, .notebook:
      guard parts.count == 2, id == "main" else { return nil }
    case .fly, .album:
      guard id.utf8.count >= 8, id.utf8.count <= 64,
        id.utf8.allSatisfy({ (48...57).contains($0) || (97...102).contains($0) })
      else { return nil }
      if kind == .album {
        guard parts.count == 3, (1...64).contains(parts[2].utf8.count),
          parts[2].utf8.allSatisfy({ (48...57).contains($0) || (97...122).contains($0) })
        else { return nil }
      } else if parts.count != 2 {
        return nil
      }
    case .build:
      guard parts.count == 2, (1...31).contains(id.utf8.count), let first = id.utf8.first, (97...122).contains(first),
        id.utf8.allSatisfy({ (97...122).contains($0) || $0 == 45 })
      else { return nil }
    case .pref:
      guard parts.count == 2, Self.preferences.contains(String(id)) else { return nil }
    }
    self.kind = kind
    self.raw = raw
  }
}

struct PreferenceVersion: Decodable, Comparable {
  let v: Int
  let counter: UInt64
  let replica: String

  static func < (lhs: Self, rhs: Self) -> Bool {
    (lhs.counter, lhs.replica) < (rhs.counter, rhs.replica)
  }

  init?(_ value: String) {
    guard let data = value.data(using: .utf8), let revision = try? JSONDecoder().decode(Self.self, from: data),
      revision.v == 1, revision.counter <= 9_007_199_254_740_991,
      (1...80).contains(revision.replica.utf8.count)
    else { return nil }
    self = revision
  }
}

@MainActor
@objc(CloudSave)
public final class CloudSave: NSObject, CKSyncEngineDelegate {
  @objc public static let didChange = "flies-save-changed"
  private static let deviceKey = "flies.cloud.replica-seed"
  private static let bindingKey = "flies.cloud.binding"
  static let jpegPrefix = "data:image/jpeg;base64,"
  static let maxJPEGBytes = 1024 * 1024
  static let maxRequestBytes = 2 * 1024 * 1024
  static let maxBatch = 40

  private struct Binding: Codable {
    let identity: String
    let token: String?
  }

  private let device: String
  private var active = false
  private var generation = 0
  private var identityCheck: Task<String, Error>?
  private var fetching: CKSyncEngine?
  private var hasCheckedAccount = false
  private var mayRestoreCachedBinding = true
  private var accountConfirmed = false
  private var status = "offline"
  private lazy var container = CKContainer(identifier: "iCloud.com.isaacthoman.flies")
  var account: CloudSaveAccount?
  var engine: CKSyncEngine?
  private var kvsReady = false
  var maySend: Bool { active && accountConfirmed }

  @objc public init(device: String) {
    self.device = device
    super.init()
    NotificationCenter.default.addObserver(
      self, selector: #selector(accountNotification(_:)), name: .CKAccountChanged, object: nil)
    NotificationCenter.default.addObserver(
      self, selector: #selector(kvsChanged(_:)), name: NSUbiquitousKeyValueStore.didChangeExternallyNotification,
      object: nil)
  }

  @objc(request:completion:)
  public func request(_ json: String, completion: @escaping (String) -> Void) {
    guard json.utf8.count <= Self.maxRequestBytes,
      let request = try? JSONDecoder().decode(SaveRequest.self, from: Data(json.utf8))
    else {
      completion(Self.encode(["ok": false, "error": SaveError.invalid.rawValue]))
      return
    }
    Task {
      let originalAccount = account
      do { completion(Self.encode(try await respond(request))) } catch {
        let failure = SaveError.from(error)
        if let interval = SaveError.retryInterval(error), let originalAccount, isCurrent(originalAccount) {
          let time = ContinuousClock.now.advanced(by: .seconds(interval))
          originalAccount.retryAfter = max(originalAccount.retryAfter ?? time, time)
        }
        if let originalAccount, isCurrent(originalAccount), failure == .quota || failure == .storage {
          setStatus(failure.rawValue)
        }
        completion(Self.encode(["ok": false, "error": failure.rawValue]))
      }
    }
  }

  @objc public func foreground() {
    guard active else { return }
    Task {
      await resolveIdentity()
      refreshCloud()
    }
  }

  private func respond(_ request: SaveRequest) async throws -> [String: Any] {
    if request.op == "open" || request.op == "refresh" {
      if request.active == false {
        setActive(false)
        return snapshot(includeAccount: false)
      }
      setActive(true)
      if !accountConfirmed, account == nil { restoreCachedAccount() }
      if !hasCheckedAccount || (request.op == "refresh" && !accountConfirmed) {
        if account == nil { await resolveIdentity() } else { foreground() }
      }
      if request.op == "refresh" || engine == nil { refreshCloud() }
      return snapshot(includeAccount: true)
    }
    if request.op == "deactivate" {
      if let replica = request.replica, let account, replica != account.replica { throw SaveError.account }
      setActive(false)
      return ["ok": true]
    }
    guard active, let account, request.replica == nil || request.replica == account.replica else {
      throw SaveError.account
    }
    switch request.op {
    case "readAuthority":
      return try await readAuthority(try keys(request, authority: true), in: account)
    case "compareExchange":
      return try await compareExchange(try changes(request, authority: true), in: account)
    case "write":
      try stage(try changes(request, authority: false), in: account)
    case "discard":
      try discard(try keys(request, authority: false), in: account)
    case "retry":
      var next = account.cache
      let parked = next.pending.filter { $0.value.block == .quota || $0.value.block == .rejected }.keys
      for key in parked { next.pending[key]?.block = nil }
      try account.commit(next)
      if let engine { enqueue(in: account, engine: engine) }
      setStatus("offline")
      refreshCloud()
    case "retainCheckpoint":
      try retainCheckpoint(request, in: account)
    case "asset":
      guard let raw = request.key, let key = SaveKey(raw), key.kind == .album else { throw SaveError.invalid }
      if let asset = try await readAsset(key, value: request.value, in: account) {
        return ["ok": true, "asset": asset]
      }
    default:
      throw SaveError.invalid
    }
    return ["ok": true]
  }

  private func keys(_ request: SaveRequest, authority: Bool) throws -> [SaveKey] {
    guard let keys = request.keys, keys.count <= Self.maxBatch, Set(keys).count == keys.count else {
      throw SaveError.invalid
    }
    return try keys.map {
      guard let key = SaveKey($0), key.isAuthority == authority else { throw SaveError.invalid }
      return key
    }
  }

  private func changes(_ request: SaveRequest, authority: Bool) throws -> [(SaveKey, SaveRequest.Change)] {
    guard let changes = request.changes, changes.count <= Self.maxBatch, Set(changes.map(\.key)).count == changes.count
    else { throw SaveError.invalid }
    return try changes.map { change in
      guard let key = SaveKey(change.key), key.isAuthority == authority, !change.value.isEmpty,
        change.value.utf8.count <= key.valueLimit, change.asset == nil || key.kind == .album,
        change.versionSpecified == authority,
        change.version.map({ (1...512).contains($0.utf8.count) }) != false
      else { throw SaveError.invalid }
      return (key, change)
    }
  }

  private func snapshot(includeAccount: Bool) -> [String: Any] {
    guard includeAccount, let account else {
      return [
        "ok": true, "enabled": false, "replica": "", "device": device,
        "documents": [String: String](), "status": includeAccount ? status : "local",
      ]
    }
    let recovery = account.cache.recovery.mapValues { checkpoint -> [String: Any] in
      var value: [String: Any] = ["value": checkpoint.value, "epoch": checkpoint.epoch]
      if let grant = checkpoint.grant { value["grant"] = grant }
      return value
    }
    return [
      "ok": true, "enabled": true, "replica": account.replica, "device": device, "status": status,
      "documents": account.cache.documents.mapValues(\.value), "pending": account.cache.pending.mapValues(\.value),
      "conflicts": account.cache.pending.filter { $0.value.block == .conflict }.keys.sorted(), "recovery": recovery,
    ]
  }

  private func setActive(_ value: Bool) {
    guard active != value else { return }
    active = value
    if !value { resetAccount() }
  }

  @objc private nonisolated func accountNotification(_ note: Notification) {
    Task { await engineAccountChanged() }
  }

  func engineAccountChanged() {
    guard active else { return }
    mayRestoreCachedBinding = false
    resetAccount()
    notify()
    foreground()
  }

  private func restoreCachedAccount() {
    let defaults = UserDefaults.standard
    guard mayRestoreCachedBinding, let token = Self.localIdentityToken,
      let data = defaults.data(forKey: Self.bindingKey),
      let previous = try? JSONDecoder().decode(Binding.self, from: data),
      token == previous.token
    else { return }
    openAccount(previous.identity)
  }

  private func resetAccount() {
    generation += 1
    hasCheckedAccount = false
    accountConfirmed = false
    kvsReady = false
    status = "offline"
    identityCheck?.cancel()
    identityCheck = nil
    account = nil
    let previous = engine
    engine = nil
    fetching = nil
    if let previous { Task { await previous.cancelOperations() } }
  }

  private static func encode(_ reply: [String: Any]) -> String {
    guard let bytes = try? JSONSerialization.data(withJSONObject: reply),
      let json = String(data: bytes, encoding: .utf8)
    else {
      return #"{"ok":false,"error":"storage"}"#
    }
    return json
  }

  static func digest(_ bytes: Data) -> String {
    SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
  }

  private static var localIdentityToken: String? {
    guard let token = FileManager.default.ubiquityIdentityToken,
      let bytes = try? NSKeyedArchiver.archivedData(withRootObject: token, requiringSecureCoding: false)
    else { return nil }
    return digest(bytes)
  }

  private func resolveIdentity() async {
    guard active else { return }
    let version = generation
    let identityCheck =
      self.identityCheck
      ?? Task {
        switch try await container.accountStatus() {
        case .available:
          let id = try await container.userRecordID()
          return Self.digest(Data(id.recordName.utf8))
        case .noAccount, .restricted: throw SaveError.account
        default: throw SaveError.offline
        }
      }
    self.identityCheck = identityCheck
    let result = await identityCheck.result
    guard generation == version, active else { return }
    self.identityCheck = nil
    hasCheckedAccount = true
    let defaults = UserDefaults.standard
    switch result {
    case .success(let identity):
      if let account, account.identity != identity {
        resetAccount()
        hasCheckedAccount = true
      }
      mayRestoreCachedBinding = true
      accountConfirmed = true
      let binding = Binding(identity: identity, token: Self.localIdentityToken)
      if let data = try? JSONEncoder().encode(binding) { defaults.set(data, forKey: Self.bindingKey) }
      openAccount(identity)
    case .failure(let error):
      accountConfirmed = false
      let reason = SaveError.from(error)
      if reason == .account {
        resetAccount()
        hasCheckedAccount = true
        defaults.removeObject(forKey: Self.bindingKey)
        setStatus("unavailable")
      } else {
        setStatus(reason.rawValue)
        if account == nil { restoreCachedAccount() }
      }
    }
  }

  private func openAccount(_ identity: String) {
    if account?.identity == identity { return }
    let defaults = UserDefaults.standard
    let seed = defaults.string(forKey: Self.deviceKey) ?? UUID().uuidString.lowercased()
    defaults.set(seed, forKey: Self.deviceKey)
    do {
      account = try CloudSaveAccount(identity: identity, replica: Self.digest(Data((seed + identity).utf8)))
      if account?.cache.zoneReset == true { status = "reset" }
      notify()
    } catch { setStatus("storage") }
  }

  private func refreshCloud() {
    guard active, accountConfirmed, let account else { return }
    if account.lostEngineChanges {
      let previous = engine
      engine = nil
      fetching = nil
      account.lostEngineChanges = false
      account.sending.removeAll()
      if let previous { Task { await previous.cancelOperations() } }
    }
    if engine == nil {
      engine = makeEngine(database: container.privateCloudDatabase, account: account)
    }
    guard let engine, fetching == nil else { return }
    fetching = engine
    NSUbiquitousKeyValueStore.default.synchronize()
    Task {
      defer { if fetching === engine { fetching = nil } }
      do {
        try await engine.fetchChanges(fetchOptions(for: account))
        guard self.engine === engine else { return }
        if status == "offline" || status == "service" || status == "unavailable" { setStatus("ready") }
        if !kvsReady {
          kvsReady = true
          reconcilePreferences(in: account, changed: nil)
        }
      } catch {
        if self.engine === engine { setStatus(SaveError.from(error).rawValue) }
      }
    }
  }

  private func onlineDatabase(for account: CloudSaveAccount) async throws -> CKDatabase {
    guard isCurrent(account) else { throw SaveError.account }
    if let retryAfter = account.retryAfter, ContinuousClock.now < retryAfter { throw SaveError.offline }
    await resolveIdentity()
    guard isCurrent(account) else { throw SaveError.account }
    guard accountConfirmed else { throw SaveError.offline }
    return container.privateCloudDatabase
  }

  func isCurrent(_ account: CloudSaveAccount) -> Bool { active && self.account === account }

  func notify() { NotificationCenter.default.post(name: Notification.Name(Self.didChange), object: self) }

  func setStatus(_ value: String) {
    guard status != value else { return }
    status = value
    notify()
  }

  private func readAuthority(_ keys: [SaveKey], in account: CloudSaveAccount) async throws -> [String: Any] {
    let database = try await onlineDatabase(for: account)
    let records = try await fetch(keys, in: account, from: database)
    return authorityReply(keys, records: records)
  }

  private func authorityReply(_ keys: [SaveKey], records: [String: CKRecord]) -> [String: Any] {
    var result: [String: Any] = [:]
    for key in keys {
      if let record = records[key.raw], let value = record["payload"] as? String, let version = record.recordChangeTag {
        var item: [String: Any] = ["value": value, "version": version]
        if let at = record.modificationDate { item["at"] = at.timeIntervalSince1970 * 1000 }
        result[key.raw] = item
      } else {
        result[key.raw] = NSNull()
      }
    }
    return ["ok": true, "records": result]
  }

  private func compareExchange(_ changes: [(SaveKey, SaveRequest.Change)], in account: CloudSaveAccount) async throws
    -> [String: Any]
  {
    let keys = changes.map(\.0)
    if keys.isEmpty { return authorityReply(keys, records: [:]) }
    guard !account.cache.zoneReset else { throw SaveError.conflict }
    let database = try await onlineDatabase(for: account)
    let fetched = try await fetch(keys, in: account, from: database)
    if changes.contains(where: { fetched[$0.0.raw] == nil && $0.1.version == nil }) {
      // The first roster CAS may precede the sync engine's first scheduled zone save.
      _ = try await database.save(CKRecordZone(zoneID: account.zone))
    }
    guard isCurrent(account) else { throw SaveError.account }
    guard !account.cache.zoneReset else { throw SaveError.conflict }
    let records = try changes.map { key, change in
      let current = fetched[key.raw]
      guard current?.recordChangeTag == change.version else { throw SaveError.conflict }
      let record = current ?? CKRecord(recordType: key.kind.rawValue, recordID: account.id(key.raw))
      record["payload"] = change.value
      return record
    }
    let response = try await database.modifyRecords(
      saving: records, deleting: [], savePolicy: .ifServerRecordUnchanged, atomically: true)
    guard isCurrent(account) else { throw SaveError.account }
    let saved = try records.map { record in
      guard let result = response.saveResults[record.recordID] else { throw SaveError.service }
      return try result.get()
    }
    // A cache failure cannot undo this server acknowledgement.
    observeAuthority(saved, missing: [], in: account)
    return authorityReply(keys, records: Dictionary(uniqueKeysWithValues: saved.map { ($0.recordID.recordName, $0) }))
  }

  private func fetch(_ keys: [SaveKey], in account: CloudSaveAccount, from database: CKDatabase) async throws
    -> [String: CKRecord]
  {
    if keys.isEmpty { return [:] }
    let response: [CKRecord.ID: Result<CKRecord, any Error>]
    do {
      response = try await database.records(for: keys.map { account.id($0.raw) })
    } catch let error as CKError where error.code == .zoneNotFound {
      guard isCurrent(account) else { throw SaveError.account }
      observeAuthority([], missing: keys.map(\.raw), in: account)
      return [:]
    }
    guard isCurrent(account) else { throw SaveError.account }
    var records: [String: CKRecord] = [:]
    var missing: [String] = []
    for key in keys {
      guard let result = response[account.id(key.raw)] else { throw SaveError.service }
      switch result {
      case .success(let record): records[key.raw] = record
      case .failure(let error as CKError) where error.code == .unknownItem || error.code == .zoneNotFound:
        missing.append(key.raw)
      case .failure(let error): throw error
      }
    }
    observeAuthority(Array(records.values), missing: missing, in: account)
    return records
  }

  private func observeAuthority(_ records: [CKRecord], missing: [String], in account: CloudSaveAccount) {
    var next = account.cache
    var changed = false
    for record in records { if account.apply(record, to: &next) { changed = true } }
    for key in missing { if next.documents.removeValue(forKey: key) != nil { changed = true } }
    if changed, persist(next, in: account) { notify() }
  }

  private func readAsset(_ key: SaveKey, value: String?, in account: CloudSaveAccount) async throws -> String? {
    let pending = account.cache.pending[key.raw]
    if let pending, value == nil || value == pending.value, let reference = pending.asset,
      let data = try? Data(contentsOf: account.stagedFile(reference), options: .mappedIfSafe), Self.validJPEG(data)
    {
      return Self.jpegPrefix + data.base64EncodedString()
    }
    guard let remote = account.cache.documents[key.raw], value == nil || value == remote.value,
      let reference = remote.asset
    else { return nil }
    let database = try await onlineDatabase(for: account)
    let record = try await database.record(for: account.assetID(reference))
    guard isCurrent(account) else { throw SaveError.account }
    guard record.recordType == "AlbumAsset", let url = (record["jpeg"] as? CKAsset)?.fileURL,
      let data = try? Data(contentsOf: url, options: .mappedIfSafe), Self.validJPEG(data)
    else { return nil }
    return Self.jpegPrefix + data.base64EncodedString()
  }

  func persist(_ next: CloudSaveAccount.Cache, in account: CloudSaveAccount) -> Bool {
    do {
      try account.commit(next)
      return true
    } catch {
      setStatus(SaveError.from(error).rawValue)
      return false
    }
  }

  private func stage(_ changes: [(SaveKey, SaveRequest.Change)], in account: CloudSaveAccount) throws {
    guard !account.cache.zoneReset || changes.allSatisfy({ $0.0.kind == .pref }) else { throw SaveError.conflict }
    var next = account.cache
    var files: [URL] = []
    do {
      try FileManager.default.createDirectory(at: account.directory, withIntermediateDirectories: true)
      for (key, change) in changes {
        var asset: String?
        var assetReady = false
        let old = next.pending[key.raw]
        if let url = change.asset {
          guard url.hasPrefix(Self.jpegPrefix),
            url.utf8.count <= ((Self.maxJPEGBytes + 2) / 3) * 4 + Self.jpegPrefix.utf8.count,
            let jpeg = Data(base64Encoded: String(url.dropFirst(Self.jpegPrefix.count))),
            Self.validJPEG(jpeg)
          else { throw SaveError.invalid }
          let reference = "Image-" + UUID().uuidString.lowercased()
          let file = account.stagedFile(reference)
          try jpeg.write(to: file, options: .atomic)
          files.append(file)
          asset = reference
        } else if old?.value == change.value {
          asset = old?.asset
          assetReady = old?.assetReady ?? false
        } else if let remote = next.documents[key.raw], remote.value == change.value {
          asset = remote.asset
          assetReady = asset != nil
        }
        if key.kind == .pref, PreferenceVersion(change.value) == nil { throw SaveError.invalid }
        if let previous = old?.asset, previous != asset { next.retiredAssets.insert(previous) }
        next.pending[key.raw] = .init(
          value: change.value, id: UUID().uuidString.lowercased(),
          base: next.documents[key.raw]?.version, asset: asset, assetReady: assetReady)
      }
      guard next.pending.values.lazy.filter({ $0.asset != nil }).prefix(33).count <= 32 else { throw SaveError.quota }
      try account.commit(next)
    } catch {
      for file in files { try? FileManager.default.removeItem(at: file) }
      throw error
    }
    publishPreferences(in: account)
    if let engine { enqueue(in: account, engine: engine) }
    notify()
  }

  private static func validJPEG(_ data: Data) -> Bool {
    guard data.count <= maxJPEGBytes, let source = CGImageSourceCreateWithData(data as CFData, nil),
      CGImageSourceGetType(source) as String? == UTType.jpeg.identifier,
      let metadata = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
      let width = metadata[kCGImagePropertyPixelWidth] as? Int,
      let height = metadata[kCGImagePropertyPixelHeight] as? Int
    else { return false }
    return (1...4096).contains(width) && (1...4096).contains(height)
  }

  private func discard(_ keys: [SaveKey], in account: CloudSaveAccount) throws {
    var next = account.cache
    for key in keys {
      if let removed = next.pending.removeValue(forKey: key.raw), let asset = removed.asset,
        asset != next.documents[key.raw]?.asset
      {
        next.retiredAssets.insert(asset)
      }
    }
    try account.commit(next)
    if let engine { enqueue(in: account, engine: engine) }
    notify()
  }

  private func retainCheckpoint(_ request: SaveRequest, in account: CloudSaveAccount) throws {
    guard let raw = request.key, let key = SaveKey(raw), key.kind == .fly, let value = request.value,
      value.utf8.count <= key.valueLimit, let payload = Self.object(value),
      payload["id"] as? String == String(raw.dropFirst(4)),
      let epoch = request.epoch, epoch <= 9_007_199_254_740_991,
      request.grant.map({
        (8...64).contains($0.utf8.count) && $0.utf8.allSatisfy({ (48...57).contains($0) || (97...102).contains($0) })
      }) != false
    else {
      throw SaveError.invalid
    }
    var next = account.cache
    if let old = next.recovery[raw], old.epoch > epoch { throw SaveError.conflict }
    if let saved = next.documents[raw]?.value, Self.matchesCheckpoint(payload, authority: saved) { return }
    let order = (next.recovery.values.map(\.order).max() ?? 0) + 1
    next.recovery[raw] = .init(value: value, epoch: epoch, grant: request.grant, order: order)
    if next.recovery.count > 4, let oldest = next.recovery.min(by: { $0.value.order < $1.value.order })?.key {
      next.recovery.removeValue(forKey: oldest)
    }
    try account.commit(next)
  }

  static func object(_ value: String) -> [String: Any]? {
    (try? JSONSerialization.jsonObject(with: Data(value.utf8))) as? [String: Any]
  }

  static func matchesCheckpoint(_ payload: [String: Any], authority: String) -> Bool {
    guard let saved = object(authority)?["payload"] as? [String: Any] else { return false }
    return NSDictionary(dictionary: saved).isEqual(to: payload)
  }

  @objc private nonisolated func kvsChanged(_ note: Notification) {
    guard let reason = note.userInfo?[NSUbiquitousKeyValueStoreChangeReasonKey] as? Int else { return }
    let keys = note.userInfo?[NSUbiquitousKeyValueStoreChangedKeysKey] as? [String]
    Task { await handleKVSChange(reason, changed: keys) }
  }

  private func handleKVSChange(_ reason: Int, changed: [String]?) {
    if reason == NSUbiquitousKeyValueStoreAccountChange {
      engineAccountChanged()
      return
    }
    guard active, let account, accountConfirmed else { return }
    switch reason {
    case NSUbiquitousKeyValueStoreQuotaViolationChange:
      setStatus("quota")
    case NSUbiquitousKeyValueStoreInitialSyncChange, NSUbiquitousKeyValueStoreServerChange:
      kvsReady = true
      reconcilePreferences(in: account, changed: changed)
    default: break
    }
  }

  private func reconcilePreferences(in account: CloudSaveAccount, changed: [String]?) {
    let store = NSUbiquitousKeyValueStore.default
    var next = account.cache
    for pref in SaveKey.preferences {
      let key = "Pref:" + pref
      let cloudKey = "v1.pref." + pref
      guard changed?.contains(cloudKey) != false,
        let entry = store.dictionary(forKey: cloudKey), entry["account"] as? String == account.identity,
        let value = entry["value"] as? String, value.utf8.count <= 2 * 1024,
        let remote = PreferenceVersion(value)
      else { continue }
      if let cached = next.documents[key].flatMap({ PreferenceVersion($0.value) }), cached > remote { continue }
      next.documents[key] = .init(value: value, version: nil, fields: nil, asset: nil, at: nil)
      if let pending = next.pending[key].flatMap({ PreferenceVersion($0.value) }), pending <= remote {
        next.pending[key] = nil
      }
    }
    if next != account.cache, persist(next, in: account) { notify() }
    publishPreferences(in: account)
  }

  private func publishPreferences(in account: CloudSaveAccount) {
    guard kvsReady, accountConfirmed else { return }
    let store = NSUbiquitousKeyValueStore.default
    for pref in SaveKey.preferences {
      let key = "Pref:" + pref
      let cloudKey = "v1.pref." + pref
      let values = [account.cache.pending[key]?.value, account.cache.documents[key]?.value].compactMap { $0 }
      guard
        let candidate = values.compactMap({ value in PreferenceVersion(value).map { (value, $0) } }).max(by: {
          $0.1 < $1.1
        })
      else { continue }
      let entry = store.dictionary(forKey: cloudKey)
      let serverValue = entry?["account"] as? String == account.identity ? entry?["value"] as? String : nil
      if let serverValue {
        guard let server = PreferenceVersion(serverValue), server < candidate.1 else { continue }
      }
      store.set(["account": account.identity, "value": candidate.0], forKey: cloudKey)
    }
  }
}
