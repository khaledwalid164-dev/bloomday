PRAGMA foreign_keys=ON;
CREATE TABLE tickets(
 id TEXT NOT NULL PRIMARY KEY, author_alias TEXT, kind TEXT NOT NULL CHECK(kind IN ('bug','idea','question','privacy','accessibility')),category TEXT NOT NULL,cluster TEXT NOT NULL,original TEXT NOT NULL CHECK(length(original)>0), month TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'new' CHECK(state IN ('new','review','confirmed','planned','fixed','verified','closed')), priority INTEGER NOT NULL DEFAULT 2 CHECK(priority BETWEEN 0 AND 3),revision INTEGER NOT NULL DEFAULT 1);
CREATE TRIGGER preserve_original BEFORE UPDATE OF original ON tickets BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TABLE suggestions(ticket_id TEXT NOT NULL REFERENCES tickets ON DELETE CASCADE,version INTEGER NOT NULL,category TEXT,summary TEXT,idea TEXT,confidence REAL CHECK(confidence BETWEEN 0 AND 1),reviewed INTEGER DEFAULT 0,PRIMARY KEY(ticket_id,version));
CREATE VIEW triage AS SELECT category,cluster,kind,COUNT(*) AS tickets,COUNT(DISTINCT author_alias) AS identified_users,SUM(author_alias IS NULL) AS anonymous_tickets,MIN(priority) AS highest_priority,SUM(state NOT IN('closed','verified')) AS unresolved FROM tickets GROUP BY category,cluster,kind;
CREATE INDEX by_cluster ON tickets(category,cluster,kind,state);
