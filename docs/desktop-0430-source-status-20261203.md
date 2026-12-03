# Desktop 0.43.0 작업 상태 (2026-12-03)

0.43은 아직 설치본 검수를 끝내거나 공개 릴리스에 올리지 않았다. Windows 잠금 중에는 원본 IntelliJ IDEA/DataGrip 또는 Rocketbrain 설치본에 입력을 보내지 않았다. 아래 결과는 소스·브라우저 UI와 소유 일회용 DB 서버 검사로 한정된다.

Home Open·Project from Existing Sources의 설치본 클릭과 Win32 폴더 선택, Back/Cancel을 같은 합성 폴더로 기록하는 [격리 검사 스크립트](idea-import-first-pages-installed-qa-043.md)는 준비했다. 스크립트와 보조 도구의 문법은 검사했지만 Windows 잠금 해제 전에는 실행하지 않았다.

| 범위 | 현재 근거 | 남은 확인 |
| --- | --- | --- |
| IntelliJ 가져오기 | Home `Open`의 원본 버튼→Windows 폴더 선택기까지 Craft Anything CLI로 직접 관찰했다. Rocketbrain 소스에는 Home Open/모델 검토, 중첩 Maven·Gradle 검토, `File > New > Project from Existing Sources`와 Find Action 첫 분기, 일반 소스의 이름·위치·형식 및 소스 루트 선택 초안이 있다. 최종 통합의 가져오기·데스크톱·DB 화면 대상 테스트 198건이 통과했다. | 원본 `Select Folder` 후 신뢰·모델·SDK·동기화, 기존 소스 마법사의 라이브러리·모듈·SDK·프레임워크·실제 Create, Enterprise 복제와 대형 Java 탐색을 같은 조건에서 끝내야 한다. |
| DataGrip 탐색·테이블 | 0.43 소스에 빈 Home의 관찰된 진입 배치, 탐색기 단일 제목, Files 오른쪽 기본 배치, 활성 스키마 그룹, 중앙 테이블의 작은 작업 줄·WHERE/ORDER, 직접 셀 편집을 넣었다. 결과 화면 대상 테스트 45건 통과·1건 조건부 건너뜀. 소유 MySQL 8.4.13과 MariaDB 11.4.8에서 Enter 임시 저장, 그리드/셀 내부 Ctrl+Enter 자동 제출, 셀 내부 Ctrl+Alt+Shift+Enter 수동 제출·커밋 뒤 다른 연결로 실제 행을 확인했다. | 원본과 설치본의 Home·탐색기 제목·툴바·위치, 같은 행의 마우스/키 흐름·실패·취소·재시작을 비교한다. 두 서버의 연결 일곱 관문도 아직 완주하지 않았다. |
| 전체 소스 | 최종 통합 소스의 두 번째 `node scripts/test-offline.js`는 3,153건 중 2,842건 통과·311건 조건부 건너뜀·실패 0건이다. 첫 실행은 Windows 임시 폴더의 `rename`이 `EPERM`을 반환해 Safe Delete 복원 검사 1건이 실패했으며, 해당 파일 단독 15건과 전체 두 번째 실행에서 같은 검사가 통과했다. 두 원시 로그는 Git에서 제외된 `research/captures/offline-0430-final-source.log`와 `offline-0430-final2.log`에 남겼다. | 311건의 조건부 실제 런타임 검사는 별도 환경이 필요하다. 설치 후보의 VSIX·workbench·설치 파일 해시는 영수증과 대조했지만 원본과 설치본 입력은 아직 남았다. |

초기 설치 후보 `D:\Rocketbrain-CodeOSS\artifacts\desktop-0430-candidate-20261203`는 편집 중 Ctrl+Enter 수정 이전에 만들어져 배포 대상으로 사용하지 않는다. 최종 소스 후보는 `D:\Rocketbrain-CodeOSS\artifacts\desktop-0430-final-source-20261203`에 새로 만들었다. VSIX SHA-256은 `2a811e3cc18c93bcaa6ae81a6acaaa650e2360830e78f2bd9b2a88321450d6e0`, 설치 파일은 218,531,041바이트·SHA-256 `466821b6e9d76711cb915950cd6226b1122e6f8d9549505f6bc6728551ceba88`이다. 패키지 영수증·실제 파일·업데이트 JSON의 크기와 해시가 일치한다. 아직 설치·입력 검증이나 릴리스는 하지 않았다. 0.43의 원본·Rocketbrain 동일 조건 전체 관문과 공급자별 51×7 완주 수는 여전히 0이다. [요구사항 전수 원장](requirements-coverage-ledger-20261202.md), [화면 흐름 감사](ui-flow-census-043-source-audit-20261203.md), [키 입력 감사](keymap-0430-installed-next-tests-20261203.md)를 기준으로 설치본 결과를 기록한다.
