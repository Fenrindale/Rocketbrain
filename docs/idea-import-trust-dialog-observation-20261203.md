# IntelliJ 프로젝트 신뢰 대화창 관찰 (2026-12-03)

Craft Anything CLI 0.6.1을 클린룸 모드로 사용했다. 격리 IntelliJ IDEA 2026.3 프로필에서 `pom.xml` 하나만 있는 새 시험 폴더를 경로 인자로 열었다. 원본 코드·리소스는 읽지 않았다. 캡처 뒤 원본 프로세스는 종료됐고 신뢰·제외 설정은 누르지 않았다.

증거 `ev_8e460f4e9a5852e378b84faea2087e94ff131d9af1c95f930b1db00d016d2c5b`는 **Trust and Open Project 'idea-open-plain-20261203'?** 대화창 637×237 PNG다. 로컬 원본 `research/captures/idea-plain-20261203.png`의 SHA-256은 `8FAED8728F23401B53903B8297F0259E5CA4C3EA25A591E37256B64ED0925DC9`다. 프로젝트에는 Maven POM만 있고 Eclipse 프로젝트 설정은 없다. 앞서 Maven·Eclipse 구성 둘을 가진 시험 폴더에서는 [모델 선택 창](idea-import-model-choice-observation-20261203.md)이 먼저 나왔다. 이 단일 구성 실행에서는 모델 선택 창 없이 아래 신뢰 창이 나타났다.

## 보이는 배치와 기본값

| 위치 | 보이는 항목 | 관찰된 상태 |
| --- | --- | --- |
| 상단 왼쪽 | 노란 경고 아이콘과 프로젝트 신뢰 질문 | 새 폴더 이름이 제목에 포함됨 |
| 제목 아래 | 폴더의 코드 실행 위험 설명과 안전 모드에서 미리 볼 수 있다는 안내 | 일반 본문 |
| 본문 아래 첫 줄 | `Trust all projects in 'captures' folder` | 체크 해제 |
| 다음 줄 | IDE와 프로젝트 폴더의 Microsoft Defender 제외 항목 추가 | 체크됨 |
| 제외 항목 아래 | 성능 개선 설명과 관리자 권한 필요 문구 | 일반 보조 문구 |
| 하단 왼쪽 | `?` 도움말 버튼 | 표시됨 |
| 하단 오른쪽 | `Trust Project`, `Preview in Safe Mode`, `Don't Open` 순서 | `Trust Project`가 강조된 기본 버튼 |

## 확인되지 않은 단계

Craft CLI의 Windows UI Automation 트리는 대화창 `Pane` **1개**만 보여 내부 버튼을 이름으로 찾지 못했다. 따라서 세 버튼이나 체크박스를 누르지 않았고, 안전 모드 편집기·프로젝트 동기화·JDK 설정·Defender 권한 요청·취소 후 상태는 관찰하지 않았다. Home/File 메뉴에서 폴더를 고르는 진입도 이번 실행에서는 거치지 않았다. 이 기록은 `IDEA-WF-IMPORT-001`의 **신뢰 대화창 화면 한 장**의 원본 근거이며 전체 가져오기 흐름이나 Rocketbrain 설치본 동등성 검증은 아니다.

이후 동일한 격리 방식에 대상 창을 확인한 CLI 키 입력을 결합해 Escape·Enter·Tab 후 Enter의 결과를 [별도 관찰 기록](idea-trust-cli-input-observation-20261203.md)에 추가했다. 이 화면 캡처 자체의 관찰 범위는 위와 같다.
