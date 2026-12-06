'use strict';

// The reference tier is DataGrip's documented support tier. It does not
// describe Rocketbrain's implementation or verification status.
const documented = [
 ['Amazon DocumentDB','complete'],['Amazon DynamoDB','complete'],['Amazon Redshift','complete'],
 ['Apache Cassandra','complete'],['Apache Derby','complete'],['Apache Hive','complete'],
 ['Azure SQL Database','complete'],['ClickHouse','complete'],['CockroachDB','complete'],
 ['Couchbase Query Service','complete'],['DuckDB','complete'],['Exasol','complete'],
 ['Google BigQuery','complete'],['Greenplum','complete'],['H2','complete'],
 ['HSQLDB','complete'],['IBM Db2 LUW','complete'],['MariaDB','complete'],
 ['Microsoft SQL Server','complete'],['Microsoft SQL Server LocalDB','complete'],
 ['MongoDB','complete'],['MySQL','complete'],['Oracle','complete'],
 ['PostgreSQL','complete'],['Redis','complete'],['Snowflake','complete'],
 ['SQLite','complete'],['Sybase ASE','complete'],['Vertica','complete'],
 ['Amazon Athena','basic'],['Apache Ignite','basic'],['Apache Phoenix','basic'],
 ['Apache Spark','basic'],['Databricks','basic'],['Denodo','basic'],
 ['Elasticsearch','basic'],['Firebird','basic'],['Google Cloud Spanner','basic'],
 ['IBM Informix','basic'],['InterSystems IRIS','basic'],['Mimer SQL','basic'],
 ['OpenEdge','basic'],['Presto','basic'],['SAP HANA','basic'],
 ['SingleStore','basic'],['Tarantool','basic'],['Teradata Vantage','basic'],
 ['TiDB','basic'],['TmaxTibero','basic'],['Trino','basic'],['YugabyteDB','basic']
];

const executable = new Map([['Amazon DynamoDB','dynamodb-local'],['MySQL','mysql'],['MariaDB','mariadb'],['PostgreSQL','postgresql'],
 ['SQLite','sqlite'],['DuckDB','duckdb'],['ClickHouse','clickhouse'],['Microsoft SQL Server','sqlserver'],
 ['Microsoft SQL Server LocalDB','localdb'],['Oracle','oracle'],['H2','h2'],['HSQLDB','hsqldb'],['Apache Derby','derby'],['CockroachDB','cockroach'],['Firebird','firebird']]);
const delegated = new Map([
 ['PostgreSQL','rocketbrain.jdbc.addDriver'],['SQLite','rocketbrain.sqlite.open'],
 ['DuckDB','rocketbrain.duckdb.open'],['MongoDB','rocketbrain.mongodb.open']
]);

const providers = Object.freeze(documented.map(([name,referenceTier],index)=>Object.freeze({
 id:`DG-VENDOR-${String(index+1).padStart(2,'0')}`,name,referenceTier,
 dialogAdapter:executable.get(name)||null,
 legacyCommand:delegated.get(name)||null,
 rocketbrainDialogStatus:name==='Amazon DynamoDB'?'dynamodb-local-only':
  name==='PostgreSQL'?'jdbc-central':name==='SQLite'?'sqlite-file-central':
  name==='DuckDB'?'duckdb-file-central':
  name==='Microsoft SQL Server'?'sqlserver-default-central':
  name==='Microsoft SQL Server LocalDB'?'localdb-setup-only':
  name==='ClickHouse'?'clickhouse-jdbc-central':
  name==='Oracle'?'oracle-jdbc-central':name==='H2'?'h2-jdbc-central':
  name==='HSQLDB'?'hsqldb-jdbc-central':
  name==='Apache Derby'?'derby-embedded-central':
  name==='CockroachDB'?'cockroach-default-central':
  name==='Firebird'?'firebird-basic-jdbc-central':
  executable.has(name)?'mysql-family-draft':delegated.has(name)?'separate-flow':'unavailable'
})));

function providerFor(value) {
 return providers.find(provider=>provider.id===value||provider.name===value||provider.dialogAdapter===value)||null;
}

// DataGrip's Basic tier can start with a user-supplied JDBC driver. This is
// only an entry into Rocketbrain's generic driver/source flow, not a named
// adapter or a claim that the provider's connection contract is satisfied.
const hasMethods=(adapter,names)=>Boolean(adapter&&names.every(name=>typeof adapter[name]==='function'));
const userJdbcEntryAvailable=(provider,driverAdapter,sourceAdapter)=>Boolean(provider&&
 provider.referenceTier==='basic'&&!provider.dialogAdapter&&
 hasMethods(driverAdapter,['list','normalize','test','save'])&&
 hasMethods(sourceAdapter,['list','normalize','test','save','open']));

module.exports={providers,providerFor,userJdbcEntryAvailable};
