# DataGrip 공식 문서 요구사항 연결 제안: 열네 번째 묶음

2026-12-05. 마지막 공식 주제 7개를 검토해 전체 미연결 주제 474/474개의 제안·분류 원장을 완성했다. 기존 216행 원장은 수정하지 않았다.

누적 466개는 기존 요구사항·갭·후보와 직접 연결을 제안했고 8개는 현재 Rocketbrain에 적용할 요구사항이 없는 공식 문서로 분류했다. 이 숫자는 구현률·화면 동등성·원본 관찰률이 아니다. 원본 및 Rocketbrain 설치본 입력 검증은 각각 0/7건이다.

| 공식 주제 | 분류 | 문서의 입력·결과와 연결 판단 |
| --- | --- | --- |
| [Big Data Tools plugin](https://www.jetbrains.com/help/datagrip/2026.3/big-data-tools-configuration.html) | retired-plugin-reference | 2026.3 Help > Big Data Tools plugin Read compatibility and supported replacement plugin names. The all-in-one Big Data Tools plugin is marked unsupported after DataGrip 2026.2; Remote File Systems and Big Data Tools Core remain supported. This is a retirement/migration note. It cannot be counted as a current DataGrip 2026.3 action or Rocketbrain parity requirement. 관련 대체 후보: DG-REQ-CAND-115-BIG-DATA-REMOTE-FILES, DG-NEW-PLUGIN-MANAGEMENT |
| [Flink](https://www.jetbrains.com/help/datagrip/2026.3/big-data-tools-flink.html) | retired-plugin-reference | 2026.3 Help > Flink Read bundled-support and compatibility notice. Flink job submission/monitoring is not bundled and the Flink plugin is unsupported beyond DataGrip 2026.2. No current 2026.3 Flink job UI is documented here; do not create a feature candidate or claim it works. |
| [Metastore Core](https://www.jetbrains.com/help/datagrip/2026.3/big-data-tools-metastore-core.html) | retired-plugin-reference | 2026.3 Help > Metastore Core Read compatibility notice for Hive Metastore, AWS Glue, Hadoop YARN, Amazon EMR and Dataproc. The Metastore Core plugin is unsupported beyond DataGrip 2026.2 and its services are not bundled. A list of retired backends is not evidence of a current DataGrip connector or Rocketbrain requirement. |
| [Spark](https://www.jetbrains.com/help/datagrip/2026.3/big-data-tools-spark.html) | retired-plugin-reference | 2026.3 Help > Spark Read compatibility notice for Spark application creation, submission and monitoring. Spark integration is not bundled and its plugin is unsupported beyond DataGrip 2026.2. The retired plugin page is excluded from current behavior acceptance. |
| [Zeppelin](https://www.jetbrains.com/help/datagrip/2026.3/big-data-tools-zeppelin-notebooks.html) | retired-plugin-reference | 2026.3 Help > Zeppelin Read compatibility notice for Zeppelin connection and notebooks. Zeppelin integration is not bundled and its plugin was last compatible with DataGrip 2023.3. This even older compatibility cutoff must not be generalized to the other Big Data Tools plugins. |
| [JetBrainsd service](https://www.jetbrains.com/help/datagrip/2026.3/jetbrainsd.html) | vendor-service-only | JetBrains Toolbox or DataGrip startup; operating-system jetbrains:// URI Launch a supported JetBrains app or open its OAuth/SSH deep link. The user-level jetbrainsd forwards the local URI to Toolbox or an IDE; a newer bundled daemon updates only on initial launch. This service and URI namespace belong to JetBrains products. Rocketbrain deep-link or updater design needs its own contract, not a copied daemon requirement. |
| [Register DataGrip](https://www.jetbrains.com/help/datagrip/2026.3/register.html) | vendor-license-only | DataGrip Welcome trial popup or Help > Register > Manage Licenses Choose JetBrains Account, activation code, license server, trial or eligible non-commercial option. The JetBrains product activates under its own terms or shows a relevant account/network/token recovery flow. JetBrains entitlement, pricing, license server and account login are not transferable requirements for the independent Rocketbrain application. No account action was performed. |

## 독립 입력 분기

| 공식 주제 | 입력 | 문서상 결과 |
| --- | --- | --- |
| [jetbrainsd.html](https://www.jetbrains.com/help/datagrip/2026.3/jetbrainsd.html) | Open jetbrains:// link while JetBrainsd is installed | The local daemon forwards it to Toolbox or an IDE without opening external listener ports. |
| [jetbrainsd.html](https://www.jetbrains.com/help/datagrip/2026.3/jetbrainsd.html) | First startup with a newer bundled daemon | The JetBrains daemon bundle may update on that first startup only. |
| [register.html](https://www.jetbrains.com/help/datagrip/2026.3/register.html) | Help > Register > JetBrains Account, code or server | A JetBrains license activates only when the corresponding entitlement and network conditions pass. |
| [register.html](https://www.jetbrains.com/help/datagrip/2026.3/register.html) | Choose Non-commercial use | A JetBrains Account and acceptance of its terms are required for that product-specific license. |
| [register.html](https://www.jetbrains.com/help/datagrip/2026.3/register.html) | Browser callback unavailable > authorization-token fallback | The user may copy a generated token link and enter the token in DataGrip. |

## 누락·문서 오류와 범위

- [이전 Big Data Tools 통합 플러그인](https://www.jetbrains.com/help/datagrip/2026.3/big-data-tools-configuration.html), [Flink](https://www.jetbrains.com/help/datagrip/2026.3/big-data-tools-flink.html), [Metastore Core](https://www.jetbrains.com/help/datagrip/2026.3/big-data-tools-metastore-core.html), [Spark](https://www.jetbrains.com/help/datagrip/2026.3/big-data-tools-spark.html)은 2026.2까지만 호환된다고 명시된다. [Zeppelin](https://www.jetbrains.com/help/datagrip/2026.3/big-data-tools-zeppelin-notebooks.html)은 2023.3까지다. 이 5개는 현재 기능 후보 누락이 아니라 지원 종료 문서다.
- [통합 플러그인 안내](https://www.jetbrains.com/help/datagrip/2026.3/big-data-tools-configuration.html)는 현재 Remote File Systems와 Big Data Tools Core가 지원된다고 안내한다. 그 동작은 0.115·0.116의 별도 요구사항 후보에 연결되어 있다.
- [JetBrainsd](https://www.jetbrains.com/help/datagrip/2026.3/jetbrainsd.html)는 JetBrains Toolbox/IDE의 jetbrains:// URI 전달 서비스다. 본문에는 서비스 이름을 Jebrainsd로 잘못 쓴 문장이 있지만 이를 독립 앱의 서비스 이름이나 동작 근거로 옮기지 않았다.
- [Register DataGrip](https://www.jetbrains.com/help/datagrip/2026.3/register.html)의 trial, JetBrains Account, 서버·코드 활성화와 비상 토큰 경로는 JetBrains 제품 라이선스에 속한다. Rocketbrain의 독립 배포 요구사항으로 복제하지 않았다.
- 앞선 묶음의 [DataGrip FAQ](https://www.jetbrains.com/help/datagrip/2026.3/faq-about-datagrip.html)·[Vagrant](https://www.jetbrains.com/help/datagrip/2026.3/vagrant-support.html)·[Quick Lists](https://www.jetbrains.com/help/datagrip/2026.3/settings-quick-lists.html)·[중복 스키마 해결](https://www.jetbrains.com/help/datagrip/2026.3/schema-objects-are-duplicated.html) 문서의 상충·오탈자도 각 행의 판단과 0.117·0.118 분류 메모에 남겼다.
- 474/474는 공식 본문을 요구사항에 연결하거나 적용 불가로 분류한 문서 검토 범위다. 216개 기능의 구현, 원본 화면 입력, 설치본 수락을 뜻하지 않는다.

재생성 검사는 node scripts/build-datagrip-requirement-links-119.mjs --check.
