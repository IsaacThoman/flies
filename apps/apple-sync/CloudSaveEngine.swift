import CloudKit
import Foundation

extension CloudSave {
  func makeEngine(database: CKDatabase, account: CloudSaveAccount) -> CKSyncEngine {
    let state = account.cache.engineState.flatMap {
      try? JSONDecoder().decode(CKSyncEngine.State.Serialization.self, from: $0)
    }
    var config = CKSyncEngine.Configuration(database: database, stateSerialization: state, delegate: self)
    config.automaticallySync = true
    let engine = CKSyncEngine(config)
    if state == nil, !account.cache.zoneReset {
      engine.state.add(pendingDatabaseChanges: [.saveZone(CKRecordZone(zoneID: account.zone))])
    }
    enqueue(in: account, engine: engine)
    return engine
  }

  func fetchOptions(for account: CloudSaveAccount) -> CKSyncEngine.FetchChangesOptions {
    // Images are in a different zone so a metadata refresh cannot download the album.
    .init(scope: .allExcluding([account.assetZone]))
  }

  public func nextFetchChangesOptions(_ context: CKSyncEngine.FetchChangesContext, syncEngine: CKSyncEngine) async
    -> CKSyncEngine.FetchChangesOptions
  {
    guard let account, engine === syncEngine else { return .init(scope: .zoneIDs([])) }
    return fetchOptions(for: account)
  }

  func enqueue(in account: CloudSaveAccount, engine: CKSyncEngine) {
    var wanted: Set<CKSyncEngine.PendingRecordZoneChange> = []
    for (raw, pending) in account.cache.pending where pending.block == nil {
      guard let key = SaveKey(raw), key.kind != .pref else { continue }
      if let asset = pending.asset, !pending.assetReady {
        wanted.insert(.saveRecord(account.assetID(asset)))
      } else {
        wanted.insert(.saveRecord(account.id(raw)))
      }
    }
    let referenced = Set(account.cache.documents.values.compactMap(\.asset))
      .union(account.cache.pending.values.compactMap(\.asset))
      .union(account.sending.values.compactMap(\.asset))
    for asset in account.cache.retiredAssets.subtracting(referenced) {
      wanted.insert(.deleteRecord(account.assetID(asset)))
    }
    let previous = Set(engine.state.pendingRecordZoneChanges)
    let removing = Array(previous.subtracting(wanted))
    let adding = Array(wanted.subtracting(previous))
    if !removing.isEmpty { engine.state.remove(pendingRecordZoneChanges: removing) }
    if !adding.isEmpty { engine.state.add(pendingRecordZoneChanges: adding) }
    var zones: Set<CKSyncEngine.PendingDatabaseChange> = []
    for change in adding {
      switch change {
      case .saveRecord(let id): zones.insert(.saveZone(CKRecordZone(zoneID: id.zoneID)))
      case .deleteRecord: break
      @unknown default: break
      }
    }
    let missing = zones.subtracting(Set(engine.state.pendingDatabaseChanges))
    if !missing.isEmpty { engine.state.add(pendingDatabaseChanges: Array(missing)) }
  }

  public func nextRecordZoneChangeBatch(_ context: CKSyncEngine.SendChangesContext, syncEngine: CKSyncEngine) async
    -> CKSyncEngine.RecordZoneChangeBatch?
  {
    guard let account, engine === syncEngine, maySend else { return nil }
    let candidates = syncEngine.state.pendingRecordZoneChanges.filter { context.options.scope.contains($0) }
    var records: [CKRecord] = []
    var deleting: [CKRecord.ID] = []
    var assetCount = 0
    for change in candidates {
      if records.count + deleting.count >= 100 { break }
      switch change {
      case .saveRecord(let id) where id.zoneID == account.zone:
        let raw = id.recordName
        guard let key = SaveKey(raw), let pending = account.cache.pending[raw], pending.block == nil,
          let record = account.makeRecord(key, pending: pending)
        else { continue }
        records.append(record)
        account.sending[raw] = pending
      case .saveRecord(let id) where id.zoneID == account.assetZone:
        guard assetCount < 4,
          let pending = account.cache.pending.values.first(where: { $0.asset == id.recordName && $0.block == nil })
        else { continue }
        let file = account.stagedFile(id.recordName)
        guard FileManager.default.fileExists(atPath: file.path) else {
          var next = account.cache
          if let key = next.pending.first(where: { $0.value.id == pending.id })?.key {
            next.pending[key]?.block = .missingAsset
          }
          setStatus("storage")
          if persist(next, in: account) {
            enqueue(in: account, engine: syncEngine)
            notify()
          }
          continue
        }
        let record = CKRecord(recordType: "AlbumAsset", recordID: id)
        record["jpeg"] = CKAsset(fileURL: file)
        records.append(record)
        assetCount += 1
        account.sending[id.recordName] = pending
      case .deleteRecord(let id) where id.zoneID == account.assetZone:
        deleting.append(id)
      default: break
      }
    }
    if records.isEmpty && deleting.isEmpty { return nil }
    return .init(recordsToSave: records, recordIDsToDelete: deleting)
  }

  public func handleEvent(_ event: CKSyncEngine.Event, syncEngine: CKSyncEngine) async {
    guard let account, engine === syncEngine else { return }
    switch event {
    case .accountChange(let change):
      if case .signIn(let user) = change.changeType,
        Self.digest(Data(user.recordName.utf8)) == account.identity
      {
        return
      }
      engineAccountChanged()
    case .stateUpdate(let update):
      guard !account.lostEngineChanges else { return }
      var next = account.cache
      next.engineState = try? JSONEncoder().encode(update.stateSerialization)
      _ = persist(next, in: account)
    case .fetchedRecordZoneChanges(let changes):
      var next = account.cache
      for modification in changes.modifications { _ = account.apply(modification.record, to: &next) }
      for deletion in changes.deletions where deletion.recordID.zoneID == account.zone {
        let key = deletion.recordID.recordName
        if let asset = next.documents.removeValue(forKey: key)?.asset { next.retiredAssets.insert(asset) }
        if let asset = next.pending.removeValue(forKey: key)?.asset { next.retiredAssets.insert(asset) }
      }
      apply(next, in: account, engine: syncEngine)
    case .fetchedDatabaseChanges(let changes):
      var next = account.cache
      for deletion in changes.deletions {
        if deletion.zoneID == account.zone {
          next.documents = next.documents.filter { SaveKey($0.key)?.kind == .pref }
          next.pending = next.pending.filter { SaveKey($0.key)?.kind == .pref }
          next.zoneReset = true
          setStatus("reset")
        } else if deletion.zoneID == account.assetZone {
          next.retiredAssets = []
        }
      }
      apply(next, in: account, engine: syncEngine)
    case .sentRecordZoneChanges(let sent):
      received(sent, in: account, engine: syncEngine)
    case .sentDatabaseChanges(let sent):
      if let failure = sent.failedZoneSaves.first { setStatus(SaveError.from(failure.error).rawValue) }
    default: break
    }
  }

  private func apply(_ next: CloudSaveAccount.Cache, in account: CloudSaveAccount, engine: CKSyncEngine) {
    guard next != account.cache else { return }
    guard persist(next, in: account) else {
      // Keep the previous cursor so an uncommitted fetch can be replayed.
      account.lostEngineChanges = true
      return
    }
    enqueue(in: account, engine: engine)
    notify()
  }

  private func received(
    _ sent: CKSyncEngine.Event.SentRecordZoneChanges, in account: CloudSaveAccount, engine: CKSyncEngine
  ) {
    var next = account.cache
    for record in sent.savedRecords {
      acknowledge(record, in: account, updating: &next)
    }
    for item in sent.failedRecordSaves {
      let id = item.record.recordID
      switch item.error.code {
      case .serverRecordChanged:
        if let server = item.error.serverRecord {
          acknowledge(server, in: account, updating: &next)
        } else if let pending = account.sending[id.recordName], next.pending[id.recordName]?.id == pending.id {
          next.pending[id.recordName]?.block = .conflict
        }
      case .zoneNotFound:
        engine.state.add(pendingDatabaseChanges: [.saveZone(CKRecordZone(zoneID: id.zoneID))])
        engine.state.add(pendingRecordZoneChanges: [.saveRecord(id)])
      case .quotaExceeded, .limitExceeded:
        setStatus("quota")
        block(id, as: .quota, in: account, updating: &next)
      default:
        let reason = SaveError.from(item.error)
        setStatus(reason.rawValue)
        if reason == .service { block(id, as: .rejected, in: account, updating: &next) }
      }
      account.sending.removeValue(forKey: id.recordName)
    }
    for id in sent.deletedRecordIDs { next.retiredAssets.remove(id.recordName) }
    for (id, error) in sent.failedRecordDeletes where error.code == .unknownItem || error.code == .zoneNotFound {
      next.retiredAssets.remove(id.recordName)
    }
    apply(next, in: account, engine: engine)
    account.removeUnusedAssetFiles()
  }

  private func acknowledge(
    _ record: CKRecord, in account: CloudSaveAccount, updating next: inout CloudSaveAccount.Cache
  ) {
    let id = record.recordID
    if id.zoneID == account.assetZone {
      if let key = next.pending.first(where: { $0.value.asset == id.recordName })?.key {
        next.pending[key]?.assetReady = true
      }
    } else {
      _ = account.apply(record, to: &next)
    }
    account.sending.removeValue(forKey: id.recordName)
  }

  private func block(
    _ id: CKRecord.ID, as reason: CloudSaveAccount.Pending.Block, in account: CloudSaveAccount,
    updating next: inout CloudSaveAccount.Cache
  ) {
    if id.zoneID == account.assetZone {
      if let key = next.pending.first(where: { $0.value.asset == id.recordName })?.key {
        next.pending[key]?.block = reason
      }
    } else if next.pending[id.recordName]?.id == account.sending[id.recordName]?.id {
      next.pending[id.recordName]?.block = reason
    }
  }
}
