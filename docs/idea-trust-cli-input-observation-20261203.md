# IntelliJ 프로젝트 신뢰 창 입력 관찰 (2026-12-03)

IntelliJ IDEA 2026.3을 격리 설정·캐시 프로필과 일회용 Maven POM 폴더로 실행했다. Craft Anything CLI 0.6.1의 `--clean-room --allow-run native-window-capture`가 각 실행의 최종 화면과 UI 트리를 저장했다. 별도 PowerShell CLI 보조 프로세스는 새로 시작한 정확한 `idea64.exe` 경로·PID·대화창 제목·창 소유자를 확인한 뒤 해당 대화창에만 키 메시지를 보냈다. 원본 프로그램 파일이나 내부 구현은 읽지 않았다. 계정 연결과 외부 프로젝트·DB 조작은 수행하지 않았다.

| 입력과 시험 폴더 | 직접 확인한 결과 | Craft 증거 |
| --- | --- | --- |
| `Escape`, `idea-open-plain-20261203` | `Trust and Open Project` 창이 닫혔다. 명령줄 경로 열기 결과로 `Cannot Execute Command` 창에 `Opening was canceled`가 표시됐다. 이 오류 창은 명령줄 진입에 한정해 해석한다. | `ev_87713cd59512d41c9a25a9e41cb828d885f55afc738fc37a3dba669ddf9d7bc0`; `research/captures/idea-input-cancel-20261203/after-escape.png`; SHA-256 `534ef70b5e81f86720f50fcce284ea08e5c7bdb816fe921af5f913e1762d1bfe` |
| 기본 초점에서 `Enter`, `synthetic-pom` | 신뢰 창이 닫히고 프로젝트 창이 열렸다. 왼쪽 Project에는 `synthetic-pom [clean-room-import]`, `pom.xml`, External Libraries, Scratches and Consoles가 보였다. | `ev_83391617afba3d5ca4707139d12bfe5171c05532fea5ad1c6140978124542ffa`; `research/captures/idea-input-enter-20261203/after-enter.png`; SHA-256 `63879440503adffd68539751591345bc311cdea2307de7c8687f142b60dd4878` |
| `Tab`만 입력, `synthetic-safe-tab` | 신뢰 창이 유지되고 `Preview in Safe Mode` 버튼에 키보드 초점 테두리가 나타났다. | `ev_a49c7514459313de5c625c81d10a728714494c968f11590d0808d67ea06d70d9`; `research/captures/idea-input-tab-20261203/after-tab.png`; SHA-256 `e2514f8face39836fce17316ac0581bd3fbf4c16d8d33fbbe883a1ac8efb2289` |
| `Tab` 후 `Enter`, `synthetic-safe-run` | 신뢰 창이 닫히고 프로젝트 창이 열렸다. 중앙 에이전트 영역에는 `Trust Project` 버튼과 신뢰된 프로젝트에서만 에이전트를 실행할 수 있다는 문구가 나타났다. 오른쪽 아래에는 안전 모드로 연 프로젝트의 구성 파일은 로드되지 않았다는 알림이 표시됐다. | `ev_4f89d96fc06285d4fec1dac0f5e42202b5a9618c692ba1868ef6328be8dbf69d`; `research/captures/idea-input-safe-20261203/after-safe.png`; SHA-256 `4025f578dc2d42f047df9daf612f337c250c736a819ef91ceb6cefb9c536923c` |

각 보조 입력 결과는 대응하는 `research/captures/idea-input-*/helper-result.json`에 남겼다. 모든 경우 대화창의 정확한 소유 PID와 키 메시지 게시 성공을 확인했고, 취소·기본 신뢰·안전 모드 선택 뒤 원래 신뢰 창이 사라졌다. `Enter` 결과의 실행 중 Craft UI 읽기 증거는 `ev_2ace20c80fdf6ee93bf457a23cdcb68787eaaa9822c3774f2367ea4b90c06ff7`이며, 안전 모드 결과는 `ev_7dc0010ff8f9f6687cf2dd2d1b601b8c6828a950208aa9d02084d90b2279bf36`이다.

이 기록은 **명령줄로 단일 POM 폴더를 연 원본 세 경로**에 한정된다. Home의 Open 버튼·File 메뉴 진입, `Don't Open` 버튼 직접 클릭, 상위 폴더 신뢰 체크, Defender 제외 선택, Maven 동기화 완료, JDK 설정과 Rocketbrain 설치본의 같은 입력·결과는 아직 비교하지 않았다. Craft의 Windows UI Automation 트리는 신뢰 창 내부 버튼을 노출하지 않아 키보드 입력과 캡처로만 확인했다. 배경 네트워크 요청 여부도 측정하지 않았다.
