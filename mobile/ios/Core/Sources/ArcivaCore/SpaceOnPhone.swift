/// Finds copies on the device that nobody needs, because the server has the same file.
///
/// What was sent once is not enough: the user may have deleted it on the server since then, or
/// its disk may be gone. So the server is asked right before.
public struct SpaceOnPhone<Photo> {
    public struct Found {
        public var safe: [Photo] = []
        public var kept = 0
        public var more = false
    }

    private static var batch: Int { 200 }
    private let api: ArcivaApi
    private let checksums: (Photo) -> [String]?

    /// `checksums` has all files of a photo. Nil if the server cannot have everything of it.
    public init(api: ArcivaApi, checksums: @escaping (Photo) -> [String]?) {
        self.api = api
        self.checksums = checksums
    }

    /// At most `limit` of the photos that can go, in their order.
    public func find(_ photos: [Photo], limit: Int) async throws -> Found {
        var found = Found(), looked = 0
        while looked < photos.count, found.safe.count < limit {
            let batch = photos[looked..<min(looked + Self.batch, photos.count)].map { ($0, checksums($0) ?? []) }
            let states = try await api.check(Array(Set(batch.flatMap(\.1))))
            for (photo, sums) in batch {
                if found.safe.count >= limit { break }
                looked += 1
                if !sums.isEmpty, sums.allSatisfy({ states[$0] == "present" }) {
                    found.safe.append(photo)
                } else {
                    found.kept += 1
                }
            }
        }
        found.more = looked < photos.count
        return found
    }
}
