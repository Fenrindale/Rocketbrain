# DataGrip `Other` 하위 메뉴 CLI 관찰 (2026-12-03)

연결이 없는 격리 DataGrip 2026.3 `default` Home을 Craft Anything CLI 0.6.1 `--clean-room --allow-run native-window-capture`로 시작했다. 별도 보조 CLI는 새 `datagrip64.exe`의 절대 경로·시작 시각·정확한 제목·PID·주 HWND와 메뉴 HWND 소유 PID를 확인했다. Home에서 `Tab` 네 번·`Enter`로 `All Data Sources`를 열고, 팝업에서 `PageDown` 두 번·`End`로 `Other`를 선택한 다음 **Right 키**를 보냈다. 같은 PID의 부모 `SunAwtWindow` 오른쪽에 새 `SunAwtWindow`(174×589)가 나타났고, 이 창만 `PrintWindow`로 촬영했다. Craft 실행 ID는 `ev_7e24653f4efeaf04ce14d79ef7d09567aae268a7e09ec893d74383d474e3c9c4`다. 원시 화면·입력은 Git에서 제외한 `research/captures/datagrip-other-submenu-20261203-run4/`에 있다.

하위 메뉴의 화면 제목은 **Basic Support**였다. 위에서 아래로 읽은 표시명은 다음과 같다.

| 순서 | 표시명 | 순서 | 표시명 | 순서 | 표시명 |
| ---: | --- | ---: | --- | ---: | --- |
| 1 | Amazon Athena | 9 | Google Cloud Spanner | 17 | SingleStore |
| 2 | Apache Ignite | 10 | IBM Informix | 18 | Tarantool |
| 3 | Apache Phoenix | 11 | InfluxDB | 19 | Teradata Vantage |
| 4 | Apache Spark | 12 | InterSystems IRIS | 20 | TiDB |
| 5 | Databricks | 13 | Mimer SQL | 21 | TmaxTibero |
| 6 | Denodo | 14 | OpenEdge | 22 | Trino |
| 7 | Elasticsearch | 15 | Presto | 23 | YugabyteDB |
| 8 | Firebird | 16 | SAP HANA | | |

하위 메뉴 PNG는 `research/captures/datagrip-other-submenu-20261203-run4/provider-menu-other.png`, SHA-256 `08ac20bb8e8d9d9c8ae622190837471e5420059fa2a2ba75b93db73e04c22f56`이다. 보조 기록 `helper-result.json`은 부모 242×774, 하위 174×589, Right 키 게시와 정확한 PID 소유, 하위·부모에 각각 Escape 게시 뒤 부모 팝업 부재를 기록한다. 중간에 하위 Escape만으로 닫힌 화면은 따로 촬영하지 않았다. Craft 캡처 후 DataGrip 시험 프로세스가 0개인 것도 확인했다. 첫 두 번의 보조 실행은 각각 해시 cmdlet과 PowerShell 변수 충돌 때문에 메뉴 내용을 얻기 전에 중단됐고, 세 번째는 180px 이상의 창만 찾는 폭 제한 때문에 이미 열린 174px 하위 창을 놓쳤다. 이 실패들을 성공 관찰로 세지 않는다.

[DataGrip 2026.3 공식 Data sources](https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html)와 [Basic Support 문서](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html)는 Complete 29개·Basic 22개 DB 계열을 열거한다. 이번 **설치 UI 메뉴**는 Complete 31개 행과 별도 `Other` 하위 23개 행을 직접 보여 준다. 메뉴의 `InfluxDB`는 공식 Basic 22개 목록에 없으며 여기서는 **화면 진입점 하나**로만 기록한다. InfluxDB의 실제 드라이버·연결 설정·SQL·탐색·그리드 기능, 공식 지원 등급과 성공 결과는 확인하지 않았다. 다른 하위 항목도 메뉴를 열어 본 것일 뿐 공급자별 연결 성공이나 JetBrains와 Rocketbrain의 동등성 근거가 아니다. 원본 코드·바이너리·자산, 사용자 프로젝트·DB·계정과 서버 접속은 읽거나 사용하지 않았다.
