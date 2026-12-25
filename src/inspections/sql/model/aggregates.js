'use strict';

// The functions that make one value of many rows, by dialect, as the original DataGrip knows them. Some that a server has are missing there, and so they are here.

const EVERYWHERE = 'COUNT SUM AVG MIN MAX', OF_MYSQL = 'STD STDDEV STDDEV_POP STDDEV_SAMP VARIANCE VAR_POP VAR_SAMP GROUP_CONCAT JSON_ARRAYAGG JSON_OBJECTAGG', PAIRS = 'CORR COVAR_POP COVAR_SAMP REGR_AVGX REGR_AVGY REGR_COUNT REGR_INTERCEPT REGR_R2 REGR_SLOPE REGR_SXX REGR_SXY REGR_SYY';
const OF_POSTGRES = 'ARRAY_AGG STRING_AGG JSON_AGG JSONB_AGG JSON_AGG_STRICT JSONB_AGG_STRICT JSON_OBJECT_AGG JSONB_OBJECT_AGG JSON_OBJECT_AGG_STRICT XMLAGG BOOL_AND BOOL_OR EVERY ANY_VALUE BIT_AND BIT_OR BIT_XOR STDDEV STDDEV_POP STDDEV_SAMP VARIANCE VAR_POP VAR_SAMP MODE RANGE_AGG RANGE_INTERSECT_AGG ' + PAIRS;
const AGGREGATES = {
  sqlite: 'TOTAL GROUP_CONCAT JSON_GROUP_ARRAY JSON_GROUP_OBJECT', mysql: OF_MYSQL, mariadb: OF_MYSQL + ' BIT_AND BIT_OR BIT_XOR MEDIAN PERCENTILE_CONT PERCENTILE_DISC', postgresql: OF_POSTGRES, cockroach: OF_POSTGRES,
  oracle: 'GROUPING GROUPING_ID JSON_ARRAYAGG JSON_OBJECTAGG XMLAGG SYS_XMLAGG ANY_VALUE STDDEV STDDEV_POP STDDEV_SAMP VARIANCE VAR_POP VAR_SAMP MEDIAN STATS_MODE STATS_T_TEST_ONE PERCENTILE_CONT PERCENTILE_DISC LISTAGG COLLECT RANK DENSE_RANK PERCENT_RANK CUME_DIST TOTAL SKEWNESS_POP SKEWNESS_SAMP ' + PAIRS,
  sqlserver: 'COUNT_BIG CHECKSUM_AGG GROUPING GROUPING_ID STDEV STDEVP VAR VARP STRING_AGG JSON_ARRAYAGG JSON_OBJECTAGG PERCENTILE_CONT PERCENTILE_DISC', h2: 'BOOL_AND BOOL_OR BIT_AND BIT_OR STDDEV_POP STDDEV_SAMP VAR_POP VAR_SAMP GROUP_CONCAT STRING_AGG SELECTIVITY'
};
// Aggregates of the servers that the original does not know. They are not counted either, but nothing is told about the columns in them.
const MORE = { postgresql: 'JSON_ARRAYAGG JSON_OBJECTAGG', oracle: 'APPROX_COUNT_DISTINCT APPROX_MEDIAN BIT_AND_AGG BIT_OR_AGG BIT_XOR_AGG BOOLEAN_AND_AGG BOOLEAN_OR_AGG CHECKSUM EVERY JSON_DATAGUIDE KURTOSIS_POP KURTOSIS_SAMP', sqlserver: 'APPROX_COUNT_DISTINCT',
  h2: 'MEDIAN ANY_VALUE STDDEV VARIANCE BIT_AND_AGG BIT_OR_AGG BIT_XOR_AGG BIT_NAND_AGG BIT_NOR_AGG BIT_XNOR_AGG EVERY SOME ANY MODE STATS_MODE HISTOGRAM ENVELOPE LISTAGG ARRAY_AGG JSON_ARRAYAGG JSON_OBJECTAGG GCD_AGG LCM_AGG ' + PAIRS };
const isOtherAggregate = (name, dialect) => Boolean(MORE[dialect]?.split(' ').includes(name.toUpperCase()));
const lists = new Map();
const namesOf = dialect => { let names = lists.get(dialect); if (!names) lists.set(dialect, names = new Set(`${EVERYWHERE} ${AGGREGATES[dialect] ?? OF_POSTGRES}`.split(' '))); return names; };

/** Whether a function with this name makes one value of many rows. */
const isAggregateName = (name, dialect) => namesOf(dialect).has(name.toUpperCase());

/** Whether a call makes one value of all rows of its group. With OVER it does not (withOver: these count, too), and MIN and MAX of several values, which SQLite has, do not either. */
function isAggregate(node, dialect, withOver = false) {
  if (node.kind !== 'call' || node.over && !withOver || !node.parts || node.parts.length > (/^pg_catalog$/iu.test(node.parts[0].value) && (dialect === 'postgresql' || dialect === 'cockroach') ? 2 : 1)) return false; const name = node.parts.at(-1).value.toUpperCase(); return namesOf(dialect).has(name) && !(/^(?:MIN|MAX)$/u.test(name) && node.items?.length > 1);
}

module.exports = { isAggregate, isAggregateName, isOtherAggregate };
