# IntelliJ·DataGrip 설정 가져오기 대조 — 0.78 요구사항

2026-12-04. 대상은 **IntelliJ IDEA 2026.3**과 **DataGrip 2026.3**의 Windows 첫 실행 및 `File > Manage IDE Settings > Import Settings…`이다. `P0-SCREEN-031/032`와 `BOTH-WF-FIRST-RUN-001`의 진입, 선택, 취소, 오류, 적용, 재시작을 각각 판정한다. 이 문서는 구현 완료 판정이 아니다.

근거 표기: **문서**는 JetBrains 2026.3 공식 도움말, **화면**은 기존 Craft Anything CLI 클린룸 캡처, **소스**는 현재 Rocketbrain 코드, **미관찰**은 원본과 Rocketbrain 설치본에 동일 입력을 보내지 않은 단계다. 기존 [IntelliJ 관찰](reference-idea-audit-20261201.md)과 [DataGrip 관찰](reference-datagrip-audit-20261201.md)은 두 제품의 첫 `Import Settings` 화면에서 `JetBrains IDEs`·`Visual Studio Code`·`Skip Import`·`Other Options`의 **위치만** 확인했다. 출처 선택 뒤 페이지와 적용 결과는 캡처하지 않았다.

## 공식 동작 계약

| 흐름 | 사용자 진입과 단계 | 결과·조건 |
| --- | --- | --- |
| IntelliJ 첫 실행 | 새 프로필을 열면 `Import Settings` → 발견한 IDE 출처 선택. 여러 JetBrains IDE 가운데 하나를 고르거나 `Other Options`에서 6개월보다 오래전에 사용한 IDE를 고른다 → 가져올 설정을 선택 → `Import Settings`. | 성공 확인 뒤 **IntelliJ Home**으로 이동한다. 첫 실행에서 건너뛰어도 나중에 ZIP을 수동으로 가져올 수 있다. [공식 첫 실행](https://www.jetbrains.com/help/idea/run-for-the-first-time.html) |
| DataGrip 첫 실행 | 같은 출처·항목 선택과 `Other Options` 흐름을 거친다. | 성공 확인 뒤 **`default` 프로젝트의 Welcome to DataGrip 탭**으로 이동한다. 첫 실행을 건너뛰어도 나중에 ZIP을 가져올 수 있다. [공식 첫 실행](https://www.jetbrains.com/help/datagrip/run-for-the-first-time.html) |
| IntelliJ의 VS Code 출처 | 첫 실행에서 `Visual Studio Code` → 가져올 설정 선택 → 적용. | 공식 안내는 **키맵, UI 테마, 설치된 확장, 최근 프로젝트**를 이 경로의 대상으로 열거한다. 제품 간 실시간 설정 동기화와는 별개다. [공식 VS Code 이전](https://www.jetbrains.com/help/idea/how-to-move-to-intellij-idea-from-vs-code.html), [설정 공유](https://www.jetbrains.com/help/idea/sharing-your-ide-settings.html) |
| 두 제품의 수동 ZIP | `File > Manage IDE Settings > Import Settings…` → 내보낸 ZIP 선택 → `Select Components to Import`에서 구성요소 선택 → `OK`. | ZIP에는 존재하는 IDE 전역 설정의 키맵·코드 스타일·색 구성·라이브 템플릿 등이 들어갈 수 있다. 프로젝트 설정은 내보내지 않으며 비내장 플러그인은 설치 파일 대신 활성 플러그인 **ID**가 기록된다. [IntelliJ 설정 공유](https://www.jetbrains.com/help/idea/sharing-your-ide-settings.html), [DataGrip 설정 공유](https://www.jetbrains.com/help/datagrip/sharing-your-ide-settings.html) |
| 이전 버전 설정 디렉터리 | 같은 수동 메뉴에서 이전 버전의 설정 디렉터리를 선택 → 가져오기를 확인한다. | 두 제품 문서는 설정이 초기화된 경우 **확인 후 재시작**하라고 안내한다. Windows 기본 위치는 `%APPDATA%\\JetBrains\\<product><version>`이며 위치가 변경될 수 있다. [IntelliJ 설정 공유](https://www.jetbrains.com/help/idea/sharing-your-ide-settings.html), [DataGrip 설정 공유](https://www.jetbrains.com/help/datagrip/sharing-your-ide-settings.html) |
| DataGrip 전역 DB 설정 ZIP | `Export Settings`에서 존재하는 **전역** 데이터 소스만 `Database: global data sources`로 내보낸다. 드라이버와 DB 설정은 해당 구성요소가 있을 때 별도 선택한다. 가져올 때 ZIP → `Select Components to Import`에서 전역 소스와 필요한 드라이버·설정 선택 → 재시작. | 프로젝트 수준 데이터 소스는 이 ZIP의 전역 소스 항목과 구분한다. 재시작 뒤 필요 자격 증명·파일 경로를 다시 확인하고 `Data Sources and Drivers`의 `Test Connection`을 실행한다. 플러그인·드라이버·전역 소스 존재 여부에 따라 선택 가능한 항목이 다르다. [DataGrip 데이터 소스](https://www.jetbrains.com/help/datagrip/managing-data-sources.html) |
| DataGrip 백업 복원 | 수동 메뉴에서 DataGrip의 이전 설정/백업 디렉터리 또는 내보낸 ZIP을 선택 → 확인 팝업 → `Restart`. | `Restore Default Settings`는 `%APPDATA%\\JetBrains\\DataGrip<version>-backup` 백업을 만든다. 공식 문서는 백업 적용 뒤 이 백업 설정이 현재 IDE 구성으로 덮일 수 있다고 경고한다. [DataGrip 설정 구성](https://www.jetbrains.com/help/datagrip/configuring-project-and-ide-settings.html) |

공식 문서는 모든 첫 실행 항목의 정확한 순서·기본 체크 상태, 실제 ZIP의 구성요소 이름 전체, 실패 팝업 문구, 취소 뒤 재진입 상태를 모두 텍스트로 규정하지 않는다. 이 세부 사항은 원본의 **새 시험 프로필과 합성 ZIP**에서 Craft Anything CLI로 직접 관찰해야 한다. 설정 동기화 계정과 GitHub·DB 암호의 가져오기까지 첫 실행 계약으로 추정하지 않는다. DataGrip 데이터 소스 XML은 일반적으로 암호를 포함하지 않지만 **URL only 연결의 JDBC URL 안에 적은 암호는 예외**이므로 시험 입력과 공개 증거에서 제외한다. [공식 데이터 소스 공유](https://www.jetbrains.com/help/datagrip/managing-data-sources.html)

### 일곱 관문별 입력·결과

| 관문 | 공식/원본의 확정 범위 | Rocketbrain 소스 판정 | 원본 화면에서 남은 관찰 |
| --- | --- | --- | --- |
| 진입 | 새 IDEA/DataGrip 프로필은 각각 `Import Settings`; 수동 ZIP은 `File > Manage IDE Settings > Import Settings…`. | 새 모드 오버레이와 수동 메뉴 진입은 존재. | 새 프로필과 이미 설정된 프로필의 진입 시점, 수동 메뉴의 정확한 위치·활성 조건. |
| 가능 조건 | 발견한 IDE를 제시하고 여러 JetBrains IDE면 출처 드롭다운, 6개월 초과 IDE는 `Other Options`. ZIP 구성요소 목록은 해당 설정의 존재 여부에 따른다. | IDEA/DataGrip Windows 설정 폴더·Code/VSCodium 설정 파일만 감지. ZIP은 코드 스타일 XML만 해석. | 설치된 원본의 제품별 출처 순서, 디렉터리·ZIP·VS Code 인식 조건, 비활성 항목 표시. |
| 화면·단계 | 출처 선택 → 가져올 항목 선택 → `Import Settings` → 성공 확인. 수동 ZIP은 파일 선택기 → `Select Components to Import` → `OK`; DataGrip 전역 DB 구성요소는 재시작 창으로 이어진다. | 하나의 오버레이에서 제한된 값 미리보기·적용. 구성요소 선택과 수동 전용 창은 없음. | 선택 화면의 레이아웃·체크 상태·텍스트, 파일 선택기, 확인/재시작 팝업. |
| 입력·취소 | `Skip Import`와 수동 선택의 `Cancel` 진입은 문서·첫 화면에서 확인. 이후 Back/Escape/창 닫기와 취소 뒤 상태는 미규정. | Back/Escape/Skip/Cancel과 코드 스타일 값 선택이 있음. | 각 단계의 Back/Escape/Cancel, 파일 선택기 취소, 선택 해제 후 진행 가능 여부. |
| 오류 | 공식 도움말은 일반 설정 가져오기 실패의 복구 경로를 설명하지만 정확한 경고·실패 표시는 규정하지 않음. | 제한된 파서·대상 변경·저장 실패 메시지가 있음. | 손상 ZIP, 빈/지원 불가 ZIP, 권한 오류, 중단, 일부 적용 실패 시 팝업과 남은 값. |
| 성공 | IDEA는 확인 뒤 Home, DataGrip은 `default` 프로젝트 Welcome. 선택 항목이 적용됨. | 제한된 전역 값 적용 뒤 홈/Welcome으로 넘어감. | 선택 항목별 실제 설정 반영, 성공 메시지와 포커스, 첫 화면의 표시 범위. |
| 지속·재시작 | 이전 버전 설정 디렉터리 가져오기는 두 제품 모두 확인·재시작. DataGrip 전역 DB ZIP도 `Restart Needed`와 재시작 뒤 자격·경로 확인 및 Test Connection. | 완료 키와 제한된 전역 값은 저장. 원본의 재시작 계약 없음. | 재시작 뒤 선택 항목의 보존, 취소한 항목의 보존, 재진입 조건, DB 전역/프로젝트 범위. |

제품·플러그인 경계: 첫 실행의 출처 검색은 공식적으로 **다른 JetBrains IDE**를 포함하므로 IDEA/DataGrip 두 폴더만으로 전체 지원을 주장할 수 없다. 내보낸 ZIP의 비내장 플러그인은 **활성 ID**만 담고 플러그인 설치 파일은 담지 않는다. IntelliJ에서 나중에 VS Code 키맵으로 수동 전환할 때는 `VSCode Keymap` 플러그인 설치를 공식 문서가 요구한다. 따라서 확장·테마·키맵 항목의 실제 적용 가능성은 대상 제품과 플러그인 존재 여부를 함께 판정해야 한다. [IDEA VS Code 이전](https://www.jetbrains.com/help/idea/how-to-move-to-intellij-idea-from-vs-code.html), [IDEA 설정 공유](https://www.jetbrains.com/help/idea/sharing-your-ide-settings.html)

## Rocketbrain 0.77 소스와의 차이

| 관문 | 현재 소스에서 확인한 동작 | 남은 차이 |
| --- | --- | --- |
| 첫 화면 진입 | `desktop/workbench/rocketbrainTitlebar.ts`의 `installFirstRun`은 모드별 완료 키로 같은 중앙 오버레이를 연다. Java에서 완료해도 새 DataGrip 모드에는 별도 첫 실행을 보인다. | 원본 설치본과 표시 시점·위치·포커스·현재/다른 제품 설정 감지는 같은 입력으로 대조하지 않았다. |
| 출처 목록과 Other Options | `src/jetbrains-settings-profiles.js`는 Windows `%APPDATA%\\JetBrains`의 **IntelliJ IDEA·DataGrip** 설정 폴더만 감지하고 수정 시각이 183일보다 오래됐거나 backup이면 older로 분류한다. 첫 실행 UI는 이를 `Other Options` 뒤에 둔다. | 공식의 “6개월보다 오래전에 사용한 IDE”와 파일 수정 시각은 같은 값이라고 확인하지 못했다. 다른 JetBrains IDE 제품군은 감지하지 않는다. 원본 출처 드롭다운 구성은 미관찰이다. |
| JetBrains 프로필·ZIP 미리보기 | `src/jetbrains-code-style-import.js`와 `src/jetbrains-settings-profiles.js`는 `codestyles/Default.xml` 또는 유일한 코드 스타일 XML의 **기본 들여쓰기 방식·폭**만 변환한다. 내보낸 EditorConfig는 지원하는 전역 들여쓰기·파일 끝 설정만 변환한다. | 첫 실행의 전체 구성요소 선택 화면, 언어별 코드 스타일, 테마, 라이브 템플릿, 플러그인 ID, DB 구성요소를 가져오지 않는다. ZIP의 `Select Components to Import` 창도 없다. |
| VS Code 미리보기 | `src/desktop-settings-import.js`는 Windows Code/VSCodium `settings.json`에서 허용한 **편집기 설정 8종**만 읽는다. `renderFirstRun`은 변경 값 목록을 보여 주고 `Import Editor Settings`를 누르면 한 번에 적용한다. | 공식이 설명한 키맵·테마·확장·최근 프로젝트의 출처별 선택·적용은 첫 실행 경로에 없다. 편집기 8종의 개별 선택도 없다. |
| 키맵의 별도 경로 | Settings의 Keymap 페이지와 `src/jetbrains-keymap-import.js`는 **하나의 사용자 정의 JetBrains 키맵 XML** 또는 ZIP을 미리 보고, 대응 가능한 Rocketbrain 명령만 선택·충돌 검사 후 적용한다. | 이 기능은 첫 실행 JetBrains 구성요소 선택과 연결되지 않는다. 키맵 전체/기본 키맵·복수 사용자 키맵과 원본 가져오기 동작을 입증하지 않는다. |
| 수동 진입 | `File > Manage IDE Settings > Import Settings…`가 첫 실행과 같은 오버레이를 다시 연다. 취소는 이전 모드의 완료 값을 변경하지 않는다. | 공식의 **ZIP/설정 디렉터리 파일 선택기 → Select Components to Import → 확인·재시작** 전용 흐름과 다르다. |
| 취소·오류 | Back, Escape, Skip/Continue, 수동 Cancel과 늦은 미리보기 응답 무효화가 있다. 원본·대상 해시 변경, 과도한 ZIP, 잘못된 XML, 일부 설정 적용 실패의 복구를 제한된 가져오기 모델에서 검사한다. | 실제 구성요소 단위 거부, 손상 ZIP 일부 항목 표시, 원본의 실패·재시작 팝업, 취소 후 재진입 상태는 미관찰·미구현이다. |
| 적용·지속 | 지원 전역 설정을 적용하고 모드별 완료 키를 저장한다. 저장 실패는 `Retry Save`·현재 세션만 계속으로 구분한다. DataGrip 모드는 가상 `default` Welcome과 별도 Files 첨부 기록을 표시한다. | 실제 DataGrip 전역 소스·드라이버·설정의 재시작 복원, 자격 재입력·Test Connection, 원본 `default` 프로젝트 자산 전체와 설치본의 지속 결과는 미검증이다. |

따라서 `P0-SCREEN-031/032`는 **부분 소스 연결**이다. 소스 시험은 화면 코드의 제한된 분기와 파일 파서를 확인하지만, 원본·Rocketbrain 설치본의 같은 입력 수락은 두 화면 모두 **0관문**이다. 전수 원장의 전체 수락은 화면 **0/322**, 공급자 연결 **0/357**이며, 이 문서의 새 요구사항이 그 숫자를 올리지 않는다. [0.77 상태](desktop-0770-source-status-20261204.md)

### 0.78 소스 후속

VS Code 출처의 변경된 편집기 설정은 첫 실행 화면에서 항목별로 선택해 적용할 수 있게 연결했다. Back·Escape·Skip·수동 Cancel은 미리보기 토큰을 폐기하고, 늦게 도착한 미리보기가 현재 화면을 다시 열지 않게 했다. 적용 전에는 출처 파일 지문과 선택한 대상 값만 재검사하며, 적용 중 취소하면 앞서 바꾼 값을 복구한다. 관련 소스 시험 233개가 통과했다. 이는 위 표의 **0.77 당시** 일괄 적용 한 가지를 좁힌 변경이며, 수동 ZIP 구성요소 창·JetBrains 전체 설정·원본과 같은 화면 위치는 여전히 미완료다. `P0-SCREEN-031/032`는 부분 소스 연결, 설치본 동일 입력 수락은 화면 **0/322** 그대로다.

## 구현 순서와 판정 가능한 결과

1. **공통 구성요소 계획 모델**: 출처 유형(IDE 프로필/설정 ZIP/VS Code), 포함 항목, 적용 범위(전역/프로젝트), 지원 여부, 재시작 필요 여부를 미리보기에서 명시한다. 실제 파일 스냅샷을 재검사하고 적용 실패 때 구성요소별 복구 상태를 돌려준다. 비밀·계정 값은 자동 출력하거나 다른 제품 저장소로 복사하지 않는다.
2. **첫 실행 화면**: 원본에서 관찰한 출처 목록·Other Options·항목 선택·확인 화면을 같은 위치와 키 흐름으로 만든다. JetBrains 코드 스타일과 이미 존재하는 제한 키맵 변환을 같은 항목 계획에 연결하되 지원하지 않는 항목은 성공으로 표시하지 않는다. VS Code의 키맵·테마·확장·최근 프로젝트는 변환 가능한 항목과 매핑 불가 항목을 구별해 선택·결과에 반영한다.
3. **수동 가져오기 화면**: 첫 실행 오버레이 재사용을 끝내고, 공식 메뉴에서 ZIP 또는 설정 디렉터리 선택, 구성요소 목록, 적용 확인과 재시작 필요 화면을 별도 흐름으로 연결한다. Cancel, 손상 파일, 빈 ZIP, 원본 변경, 중단 후 재시작을 각각 시험한다.
4. **DataGrip 구성요소**: 전역 데이터 소스·사용자 드라이버·DB 설정의 내보낸 ZIP을 각자 식별하고, 프로젝트 소스와 분리해 선택·복원한다. 암호는 자동 이관 성공으로 세지 않고 재입력·Test Connection을 요구한다. 모드별 `default` 프로젝트와 전역 설정의 지속 범위를 분리한다.
5. **설치본 수락**: 새 IDEA/DataGrip 시험 프로필, 비밀 없는 합성 프로필·ZIP·VS Code 설정을 준비한다. Craft Anything CLI로 원본의 각 출처 선택, 항목 체크/해제, Back/Escape/Skip, 손상 파일, 적용 확인·재시작, Home/Welcome 결과를 기록한다. 동일 화면 크기·입력·파일을 0.77 이후 Rocketbrain 격리 설치본에 적용하고 **각 화면의 일곱 관문**(진입, 가능 조건, 창, 입력·취소, 오류, 성공, 재시작)을 따로 판정한다. 원시 화면과 사용자 설정·비밀값은 공개 저장소에 넣지 않는다.

설정 가져오기와 프로젝트/저장소 가져오기는 별도 흐름이다. 이 계획은 Enterprise Clone과 Java 프로젝트 모델 가져오기 완료를 주장하지 않는다.
