# Amazon DynamoDB Local source route

The [DataGrip 2026.3 DynamoDB guide](https://www.jetbrains.com/help/datagrip/dynamodb.html) describes a named provider with a General connection screen, Test Connection, table explorer, PartiQL console and data editor. Rocketbrain now has a bounded **DynamoDB Local** route through those same entry points. The general [Data Sources and Drivers guide](https://www.jetbrains.com/help/datagrip/data-sources-and-drivers-dialog.html) describes the shared Test and Apply flow.

Source route: choose **Amazon DynamoDB** in Data Sources and Drivers; enter a loopback host, port and region; Test; Apply; connect from Database Explorer; open a table or query console; run one read-only PartiQL `SELECT` of an observed table; view rows in the read-only grid. The source keeps no AWS credentials and uses fixed dummy credentials solely with a numeric loopback endpoint (`localhost` is mapped to `127.0.0.1`). Redirects are rejected. It does not install a driver or start DynamoDB Local.

Verified against the official DynamoDB Local 3.3.2 distribution (SHA-256 `667CDE09F96F4785CEDE4D107D8066011E5EECEB5DD4566EA8C74C0D378FE919`): transient Test, Apply, table listing, DescribeTable, a real PutItem fixture, ExecuteStatement, read-only grid row conversion and disconnect invalidation. The temporary table was deleted. The extension build and source command bridge tests passed.

The verified distribution is retained at `D:\Rocketbrain-CodeOSS\fixtures\dynamodb-local-147` for repeatable local provider checks. Its test server is stopped; it contains no test table or user credentials.

This is **not full Amazon DynamoDB provider parity**. AWS Profile authentication, cloud/remote endpoints, arbitrary PartiQL, writes, grid edits, advanced driver options, and original/installed paired GUI checks remain open. It should be recorded as a local-only named source route in the 51-provider ledger; the DataGrip `Complete` tier is a reference classification, not Rocketbrain's completion state. The 0.139 source-stage audit remains an historical snapshot.
