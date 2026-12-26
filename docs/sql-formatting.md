# SQL formatting

Use **Reformat Code** (Ctrl+Alt+L), **Rocketbrain: Format SQL**, or the editor's **Format Document** and **Format Selection** in a SQL editor. The formatter lays out MySQL, MariaDB, PostgreSQL, Oracle, SQL Server, SQLite, H2, HSQLDB, Derby, DuckDB and generic SQL. It reads a console in the dialect of its data source and a file in the one chosen under SQL Dialects, and follows the indents of the editor.

It changes white space only, unless a setting asks for another case of words or for quotes around names. Every statement is laid out on its own. After the layout its words, texts and comments are compared with those before; when they differ, or when nothing of the statement can be read, it stays as it was and the status bar says how many statements did. A script may hold `DELIMITER` lines, `GO`, the slash of SQL*Plus, client commands and stored programs. The text between `@formatter:off` and `@formatter:on` stays as it is.

The style is set under **Editor | Code Style | SQL | General** and kept in `rocketbrain.sql.codeStyle`: an object with the settings that differ from the usual ones, under the names of the code style files of DataGrip.

```json
"rocketbrain.sql.codeStyle": { "KEYWORD_CASE": 2, "QUERY_EL_COMMA": 1 }
```

The indents are the editor settings `editor.tabSize`, `editor.indentSize` and `editor.insertSpaces` of the languages `sql`, `rocketbrain-sqlite`, `duckdb-sql` and `rocketbrain-jdbc`. The older settings `rocketbrain.sql.formatting.style` and `rocketbrain.sql.formatting.keywordCase` are moved into the style once. A code style of an IDE or of a project (`.idea/codeStyles/Project.xml`) can be imported under **Import Settings**.

What was measured, what was decided and what remains is in [desktop-05020-sql-layout.md](desktop-05020-sql-layout.md) (Korean).
