# DataGrip Basic 연결창 원본 관찰 준비

이 문서는 [공식 Basic Support 공통 절차](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html)와 이미 촬영한 [원본 `Other` 메뉴](datagrip-other-submenu-cli-observation-20261203.md)를 다음 설치본 관찰에 연결한다. 대상은 Amazon Athena (`DG-PROV-CONNECT-030`), Apache Ignite (`031`), Trino (`050`)다. [계획 fixture](datagrip-basic-original-ui-observation-prep-20261203.json)는 세 공급자의 격리 프로필과 일곱 관문을 정의한다. 후속 [Athena 부분 관찰](datagrip-basic-athena-original-ui-observation-20261203.md)에서는 메뉴까지 확인했고, [Ignite·Trino 시도](datagrip-basic-ignite-trino-original-ui-attempt-20261203.md)는 공통 공급자 목록에서 중단됐다. 세 공급자의 연결창은 아직 촬영하지 못했다.

| 원본 설치본 관문 | Athena | Ignite | Trino |
| --- | --- | --- | --- |
| `entryPoint` | `blocked`: Basic 하위 메뉴의 행까지 | `blocked`: 공통 공급자 목록까지 | `blocked`: 공통 공급자 목록까지 |
| `dialogOrPopup` | `blocked`: 선택 뒤 연결창 미확인 | 미관찰 | 미관찰 |
| `enabledConditions`·`inputAndCancel`·`errorOutcome`·`successOutcome`·`restartOrPersistence` | 각 미관찰 | 각 미관찰 | 각 미관찰 |

이 표는 원본 설치본에서 시도한 칸만 표시한다. Rocketbrain 설치본의 동일 조건 수용 완료는 계속 **0/357**이다.

## 준비된 격리 fixture

`node scripts/check-datagrip-basic-original-ui-prep.js`는 공급자 ID·Basic 분류·다섯 질문·일곱 관문을 읽기 전용으로 검사한다. `--prepare`는 저장소에서 제외되는 `research/captures/datagrip-basic-original-ui-20261203/{athena,ignite,trino}/`에만 `idea.properties`와 빈 config·system·plugins·log·captures 폴더를 만든다. 기존 파일을 덮어쓰지 않고, 해당 경로가 Git에서 제외되는지도 확인한다. 두 명령 모두 DataGrip이나 Craft를 실행하지 않는다. 실제 관문 상태는 별도 [관찰 오버레이](requirements-observations-20261202.json)에서 판정한다.

나중에 원본을 실행할 때 공급자별 `idea.properties`를 `DATAGRIP_PROPERTIES`로 지정한다. 네 경로를 분리하는 방식은 [JetBrains 공식 설정 경로 안내](https://support.jetbrains.com/hc/en-us/articles/40501983422098-Changing-IDE-default-directories-used-for-config-plugins-and-caches-storage)에 따른다. 사용자 DataGrip 설정을 가져오지 않고 빈 `default` 프로젝트만 연다. 이 fixture에는 계정·호스트·암호·JAR·실제 데이터베이스가 없다.

## GUI QA가 끝난 뒤 실행할 관찰

원본 GUI 관찰은 다른 GUI QA가 끝나고 같은 세션에서 다른 DataGrip 시험 프로세스가 없을 때만 수행한다. 각 공급자를 격리 프로필로 별도 실행하고, Craft Anything CLI `--clean-room --allow-run native-window-capture`로 주 창과 UI 트리를 저장한다. `runtime-ui-read`로 새 PID의 창 구조를 확인하고, `runtime-ui-walkthrough-record`는 이름·식별자가 실제 노출된 제어에만 사용한다. 원본 Swing 내부 컨트롤은 이전에 UIA 8노드만 노출된 적이 있으므로, Craft만으로 선택할 수 없는 항목에는 과거 [정확한 PID·HWND 입력 보조 방법](datagrip-postgresql-data-source-dialog-observation-20261203.md)과 같은 PowerShell CLI를 붙인다. 보조 입력은 새 실행 파일의 절대 경로·시작 시각·정확한 창 제목·PID·대상 HWND 소유가 모두 일치하고, 직전 캡처에서 목표 항목이 보일 때에만 그 창에 보낸다. 별도 컴퓨터 사용 도구나 원본 내부 파일은 사용하지 않는다.

대상 프로세스가 둘 이상이거나 기존 사용자 프로필의 창이 섞여 있거나, 창 제목·PID·HWND 소유·전경 상태가 불일치하면 입력 전에 중단한다. 메뉴 행 순서나 창 크기가 이전 캡처와 다르면 새 화면을 읽고 다시 표적을 정한다. 버튼·필드가 화면 또는 UIA에 확인되지 않으면 좌표를 추정하지 않는다. 입력 게시만 성공하고 화면 전환이 확인되지 않으면 그 관문은 미관찰이다. `Cancel`도 실제 버튼 선택과 다시 연 화면을 따로 확인하기 전에는 성공으로 세지 않는다.

| 공급자 | 이미 관찰한 Basic 메뉴 행 | 다음에 관찰할 전환 |
| --- | ---: | --- |
| Amazon Athena | 1 | `Other`의 선택 행을 다시 촬영 → 연결창 제목·필드·Driver·인증·URL 읽기 |
| Apache Ignite | 2 | 같은 경로에서 선택 행을 확인 → 동일한 화면 항목 읽기 |
| Trino | 22 | 앞선 21개 항목을 고정 입력 횟수로 가정하지 않고 화면에서 Trino 강조를 확인 → 연결창 읽기 |

메뉴 순서는 2026.3의 [이전 캡처](datagrip-other-submenu-cli-observation-20261203.md)에만 근거한다. 실행마다 선택 직전 표시명을 재확인한다. 그 메뉴에는 공식 22종 외 `InfluxDB` 행도 보였으므로 문서 목록 순서를 곧바로 키 입력 횟수로 쓰지 않는다.

## 관문별 기록 기준

| 관문 | 화면에서 확보할 근거 | 이 fixture의 한계 |
| --- | --- | --- |
| `entryPoint` | Other, File > Data Sources, Drivers 진입을 각각 시도한 화면과 선택 행·창 전환 | 한 경로만 열리면 전체 진입 관문 완료로 세지 않음 |
| `enabledConditions` | Driver 다운로드 상태, 비활성 컨트롤, 표시된 필수 조건 | Download·드라이버 설치·계정 연결 금지 |
| `dialogOrPopup` | 정확한 창 제목, General과 다른 탭, Driver·Connection type·Authentication 목록, 필드와 기본값, URL | 목록이 열리지 않으면 항목·기본값을 추정하지 않음 |
| `inputAndCancel` | 비밀값 없는 일회용 초안만 변경, 실제 Cancel 버튼 선택 전후와 다시 연 화면, 별도 Escape 결과 | Test·Apply·OK는 실행하지 않음. Escape 게시 사실만으로 취소 성공을 판정하지 않음 |
| `errorOutcome` | 연결 시도 없이 자체 표시되는 로컬 오류만 촬영 | 해당 오류가 없으면 미관찰 또는 blocked; 네트워크 오류를 만들지 않음 |
| `successOutcome` | 이번 fixture에는 해당 없음 | 실서버·실계정 접속 없음. 완료 처리하지 않음 |
| `restartOrPersistence` | Cancel 후 같은 격리 프로필에서 초안이 남는지 재열기 | 저장된 소스와 재시작 보존은 미관찰 |

원시 PNG·UI 트리·입력 로그는 무시된 `research/captures` 안에 둔다. 공개 문서에는 화면에서 판독한 컨트롤 이름·상태와 증거 해시·상대 경로만 적는다. 관문이 실제로 관찰된 뒤에만 `providerConnectionObservations`에 `referenceInstalled`와 `version`·`fixtureId`·`recordPath`를 추가한다. Rocketbrain의 동일 조건 결과가 없는 한 `pairedSameConditions`는 올리지 않는다. 현재 세 공급자뿐 아니라 전체의 완전 지정 계약은 **0/51**, 설치본 동일 조건 관문은 **0/357**이다.
