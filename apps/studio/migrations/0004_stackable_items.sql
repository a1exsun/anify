CREATE TABLE world_stackable_items (
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  PRIMARY KEY (world_id, item_id)
);

INSERT OR IGNORE INTO world_stackable_items (world_id, item_id)
SELECT w.id, json_extract(item.value, '$.id')
FROM worlds w
JOIN world_revisions r ON r.world_id = w.id AND r.revision = w.current_revision,
     json_each(r.source_json, '$.locales') locale,
     json_each(locale.value, '$.metadata.items') item
WHERE json_extract(item.value, '$.stackable') = 1;

CREATE TRIGGER prevent_disabling_item_stacking
BEFORE INSERT ON world_revisions
BEGIN
  SELECT RAISE(ABORT, 'Stackable cannot be disabled once enabled.')
  WHERE EXISTS (
    SELECT 1
    FROM json_each(NEW.source_json, '$.locales') locale,
         json_each(locale.value, '$.metadata.items') item
    JOIN world_stackable_items locked
      ON locked.world_id = NEW.world_id
     AND locked.item_id = json_extract(item.value, '$.id')
    WHERE json_type(item.value, '$.stackable') IS NOT 'true'
  );
END;

CREATE TRIGGER remember_stackable_items
AFTER INSERT ON world_revisions
BEGIN
  INSERT OR IGNORE INTO world_stackable_items (world_id, item_id)
  SELECT NEW.world_id, json_extract(item.value, '$.id')
  FROM json_each(NEW.source_json, '$.locales') locale,
       json_each(locale.value, '$.metadata.items') item
  WHERE json_type(item.value, '$.stackable') = 'true';
END;
