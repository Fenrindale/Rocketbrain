# DataGrip 설정 ZIP의 전역 데이터베이스 구성 가져오기

2026-12-06 소스 구현·합성 ZIP 시험 기준. 원본 DataGrip 2026.3 내보내기와 Rocketbrain 설치본 입력 대조는 Windows 잠금 해제 통지를 기다리고 있어 아직 수행하지 않았다. [DataGrip 데이터 소스 공유 문서](https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html)에 따르면 설정 ZIP에는 전역 데이터 소스가 포함되며 프로젝트 데이터 소스는 포함되지 않는다. [JetBrains 설정 백업 문서](https://www.jetbrains.com/help/datagrip/sharing-your-ide-settings.html)의 구성요소 선택을 따라 전역 데이터 소스와 드라이버 설명을 각각 선택할 수 있게 했다.

## 구현한 경로

1. `Import Settings…`에서 ZIP을 고르면 코드 스타일, 전역 데이터 소스, 드라이버 등 감지된 구성요소를 미리 보여 준다. 지원하지 않는 구성요소는 선택할 수 없고, 지원 후보와 건너뛴 항목의 수·이유를 표시한다. Code Style과 데이터베이스 구성요소는 저장소가 달라 별도 적용한다.
2. `global-data-sources`는 비밀 없는 MySQL/MariaDB 전역 소스만 후보로 만든다. `drivers`는 기본 MySQL/MariaDB 클래스의 설명만 저장한다. 저장된 드라이버 설명은 현재 Data Sources and Drivers 목록·연결 설정에 연결되지 않는다. 파일 경로, 사용자 JAR, 외부 드라이버 URL, 자격 정보, 다른 공급자 설정은 가져오지 않는다. 원본 ZIP은 추출하거나 변경하지 않는다.
3. 적용 시 현재 프로젝트 및 전역 소스와 이름·그룹 충돌을 검사한다. 전역 소스와 드라이버 설명을 함께 선택하면 `context.globalState`의 단일 레코드에 한 번 기록한다. 취소, ZIP 변경, 충돌, 저장 실패는 이 레코드를 변경하지 않는다. 기존 JSON 프로필 가져오기는 프로젝트 범위로 남는다.
4. 새 전역 소스는 DB 연결 Explorer에서 `Global`로 표시되고 다른 프로젝트 및 앱 재시작에서도 읽힌다. 비어 있는 사용자명은 연결 전 편집해야 하며, 비밀번호는 이 경로에 저장하지 않는다. 사용자가 로컬에서 자격 정보를 입력하고 `Test Connection`을 실행해야 한다. 이 설정 적용 자체에는 재시작이 필요하지 않다.

## 검증과 경계

`node --test test/jetbrains-datagrip-settings-import.test.js test/datagrip-global-profile-state.test.js test/scoped-connection-profiles.test.js test/jetbrains-datagrip-zip.test.js test/jetbrains-code-style-import.test.js test/jetbrains-settings-profiles.test.js test/connection-profiles.test.js`: 56개 통과. `test/desktop-workbench.test.js`의 수동 ZIP 관련 선택 시험 4개, `node scripts/build.js` 및 `desktop/patch-workbench.cjs`의 workbench 변환도 통과. 합성 ZIP으로 구성요소별 적용, 전역 저장, 새 프로젝트 노출, 연결 전 사용자명 요구, 취소·변경·충돌·실패 시 미변경을 확인했다.

원본 DataGrip ZIP의 실제 XML 직렬화, 설치본 버튼 흐름, 실제 MySQL/MariaDB 연결은 미검증이다. DataGrip `Database: settings` 구성요소, 프로젝트 `.idea` 데이터 소스, 클립보드 XML 가져오기, 다른 공급자의 전역 설정, 사용자 드라이버 JAR은 이 경로에서 지원하지 않는다. `globalState`는 여러 프로세스에 걸친 비교 후 교환 트랜잭션을 제공하지 않으므로 동시에 여러 Rocketbrain 창에서 같은 전역 설정을 바꾸는 상황은 재검토가 필요하다.
