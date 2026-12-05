# Enterprise Java source navigation check

2026-12-05. In the authorized local Enterprise project copy, the current 0.112 source candidate ran the owned source-only Gradle shadow and an actual managed JDT LS process. The test did not read credential files, clone again, launch a GUI, or modify the original checkout.

| Observation | Result |
| --- | --- |
| Statically reviewed Gradle members | 15; 2 missing members remain outside that review |
| Reviewed source roots | 16 |
| Source roots returned by actual JDT | 16 |
| Bounded lexical Java method calls | 40 |
| Definition requests made before success | 1 |
| Definition target | Resolved in the same source root |
| Original checkout Git state | Unchanged before and after |

The conditional test was test/enterprise-gradle-shadow-jdt.integration.test.js with the owned checkout and existing JDK/JDT configuration paths supplied through environment variables. It passed 1/1 in 115.7 seconds. A separate current-source Clone-to-Java continuation test on that checkout passed 1/1 and preserved the 15 reviewed members and Git state. The latter uses a synthetic JDT observation, so it is not a second JDT run.

The real JDT test uses a reviewed source shadow with Gradle import disabled. It establishes one source-navigation backend path, not a complete Gradle project import, a cross-module definition, or the user-reported Ctrl+click gesture. Original IntelliJ and installed Rocketbrain still require paired input after Windows unlock.
