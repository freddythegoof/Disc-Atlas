-- Overmold rim opacity (docs/overmold-dual-opacity.md): a clear overmold copy's rim piece, 0 (the most transparent the
-- renderer draws) to 100 (opaque), on its own slider beside the flight plate's finish_opacity. NULL follows finish_opacity,
-- so every existing row draws both parts at the one value it was saved with. Always NULL on a one-piece mold or an opaque copy.
ALTER TABLE bag_discs ADD COLUMN rim_opacity INTEGER
 CHECK(rim_opacity IS NULL OR (typeof(rim_opacity)='integer' AND rim_opacity BETWEEN 0 AND 100));
