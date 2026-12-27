PRAGMA foreign_keys=ON;
CREATE TABLE profiles(
 user_id TEXT PRIMARY KEY NOT NULL, display_name TEXT, country TEXT CHECK(country IS NULL OR country GLOB '[A-Z][A-Z]'),
 app_language TEXT NOT NULL, consent_version TEXT NOT NULL, named_metrics INTEGER NOT NULL DEFAULT 0 CHECK(named_metrics IN(0,1)), support_link INTEGER NOT NULL DEFAULT 0 CHECK(support_link IN(0,1)));
CREATE TABLE favorite_month(user_id TEXT REFERENCES profiles ON DELETE CASCADE NOT NULL,month TEXT NOT NULL,category TEXT NOT NULL CHECK(category IN ('study','recipes','planning','hobbies','other')), PRIMARY KEY(user_id,month));
CREATE TRIGGER no_optout BEFORE INSERT ON favorite_month WHEN COALESCE((SELECT named_metrics FROM profiles WHERE user_id=NEW.user_id),0)<>1 BEGIN SELECT RAISE(ABORT,'no consent'); END;
CREATE TRIGGER immutable BEFORE UPDATE ON favorite_month BEGIN SELECT RAISE(ABORT,'replace via insert only'); END;
CREATE TRIGGER revoke AFTER UPDATE OF named_metrics ON profiles WHEN NEW.named_metrics=0 BEGIN DELETE FROM favorite_month WHERE user_id=NEW.user_id; END;
CREATE VIEW current_preferences AS SELECT user_id,display_name,country,app_language,month,category FROM profiles LEFT JOIN favorite_month USING(user_id);
