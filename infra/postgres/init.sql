-- Runs once, when the Postgres volume is first created.
-- Roles follow the product plan, section 4.6. Passwords are development values only.
--
--   inkframe_owner   owns the tables and runs migrations.
--   inkframe_app     used by the web process for requests from one person.
--   inkframe_system  used by the collaboration write queue and the worker.
--
-- Neither running role owns tables or may bypass row-level security. Each
-- migration grants table privileges to them and enables row-level security
-- on the tables it creates. Nothing is granted by default, so a table that a
-- migration forgets stays closed rather than open.

CREATE ROLE inkframe_owner LOGIN PASSWORD 'inkframe_owner';
CREATE ROLE inkframe_app LOGIN PASSWORD 'inkframe_app' NOBYPASSRLS;
CREATE ROLE inkframe_system LOGIN PASSWORD 'inkframe_system' NOBYPASSRLS;

CREATE DATABASE inkframe OWNER inkframe_owner;
CREATE DATABASE inkframe_test OWNER inkframe_owner;

\connect inkframe
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO inkframe_app, inkframe_system;

\connect inkframe_test
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO inkframe_app, inkframe_system;
