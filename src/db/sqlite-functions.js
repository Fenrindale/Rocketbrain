'use strict';

// The functions of SQLite with the number of their arguments, and its modules of virtual tables, for the completion list (docs/desktop-04890-sql-completion.md).
// Both are what SQLite 3.54.1, which comes with Node.js, says of itself in `pragma function_list` and `pragma module_list`. DataGrip asks the
// data source the same question, so its rows have the same form: a function once for each number of arguments, and empty brackets for one that takes any number.
const FUNCTIONS = {
  0: 'changes count cume_dist current_date current_time current_timestamp dense_rank fts5_source_id last_insert_rowid percent_rank pi random rank row_number sqlite_source_id sqlite_version total_changes',
  1: 'abs acos acosh asin asinh atan atanh avg ceil ceiling cos cosh count degrees exp first_value floor fts3_tokenizer fts5 fts5_insttoken geopoly_area geopoly_bbox geopoly_blob geopoly_ccw geopoly_debug geopoly_group_bbox geopoly_json group_concat hex json json_array_length json_error_position json_group_array json_pretty json_quote json_type json_valid jsonb jsonb_group_array lag last_value lead length likely ln load_extension log log10 log2 lower ltrim matchinfo max median min ntile octet_length offsets optimize quote radians randomblob round rtreedepth rtrim sign sin sinh sqlite_compileoption_get sqlite_compileoption_used sqrt subtype sum tan tanh total trim trunc typeof unhex unicode unistr unistr_quote unlikely upper zeroblob',
  2: 'atan2 fts3_tokenizer fts5_locale geopoly_overlap geopoly_within glob group_concat ifnull instr json_array_length json_group_object json_patch json_pretty json_type json_valid jsonb_group_object jsonb_patch lag lead like likelihood load_extension log ltrim match matchinfo mod nth_value nullif percentile percentile_cont percentile_disc pow power round rtreenode rtrim sqlite_log string_agg substr substring timediff trim unhex',
  3: 'geopoly_contains_point lag lead like replace substr substring', 4: 'geopoly_regular', 7: 'geopoly_xform',
  any: 'bm25 char coalesce concat concat_ws date datetime format fts5_get_locale geopoly_svg highlight if iif json_array json_array_insert json_extract json_insert json_object json_remove json_replace json_set jsonb_array jsonb_array_insert jsonb_extract jsonb_insert jsonb_object jsonb_remove jsonb_replace jsonb_set julianday max min printf rtreecheck snippet strftime time unixepoch'
};
const MODULES = 'dbstat fts3 fts3tokenize fts4 fts4aux fts5 fts5vocab geopoly rtree rtree_i32'.split(' ');
/** The table in which SQLite keeps what a database holds. It stands in no list of tables that is read from the database. */
const MASTER = { name: 'sqlite_master', columns: [['type', 'text'], ['name', 'text'], ['tbl_name', 'text'], ['rootpage', 'int'], ['sql', 'text']].map(([name, type]) => ({ name, type })) };

let made;
/** [[name, arguments as they are shown]], in the alphabet, the fewest arguments first. */
const signatures = () => made ??= Object.entries(FUNCTIONS).flatMap(([count, names]) => names.split(' ').map(name => [name, `(${Array(count === 'any' ? 0 : Number(count)).fill('any').join(', ')})`]))
  .sort(([a, mine], [b, other]) => a < b ? -1 : a > b ? 1 : mine.length - other.length);

module.exports = { MASTER, MODULES, signatures };
