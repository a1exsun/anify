-- The Worker compares a draft with the one before it, so deleting an item frees its ID.
DROP TRIGGER prevent_disabling_item_stacking;
DROP TRIGGER remember_stackable_items;
DROP TABLE world_stackable_items;
