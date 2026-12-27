-- Only sealed monthly totals. No event stream or user identifiers.
CREATE TABLE totals(month TEXT NOT NULL,category TEXT NOT NULL CHECK(category IN ('study','recipes','planning','hobbies','other')), contributors INTEGER NOT NULL CHECK(contributors>=20),active_minutes INTEGER NOT NULL CHECK(active_minutes BETWEEN 0 AND contributors*1800), PRIMARY KEY(month,category));
CREATE VIEW ranking AS SELECT month,category,contributors,active_minutes,ROUND(active_minutes*1.0/contributors,1) AS mean_minutes, DENSE_RANK() OVER(PARTITION BY month ORDER BY active_minutes DESC) AS position FROM totals;
