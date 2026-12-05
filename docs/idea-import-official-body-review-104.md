# IntelliJ 가져오기 공식 본문 추가 검토

2026-12-05. [공식 주제 색인](idea-official-topic-census-20261205.md)에서 본문 검토 기록이 없던 992개 중 프로젝트 열기·가져오기·신뢰 관련 **7개** 본문을 확인하고, 기존 [26개 가져오기 분기](idea-import-flow-census-092.md)에 연결했다. [항목별 관찰 질문](idea-import-official-body-review-104.json)은 기존 기능을 새로 완료 또는 누락으로 판정하지 않는다. 본문 검토 기록이 없는 주제는 이 범위에서 **985개**다.

| 공식 설명 | 기존 분기 | 추가로 같은 입력을 대조할 화면 |
| --- | --- | --- |
| [프로젝트 가져오기 마법사](https://www.jetbrains.com/help/idea/2026.3/import-project-or-module-wizard.html) | IMP-005·006·012~015 | 외부 모델/일반 소스, 소스 루트·라이브러리·모듈 선택과 SDK·프레임워크 |
| [빌드 도구 가져오기](https://www.jetbrains.com/help/idea/2026.3/importing-process.html) | IMP-023·024 | 신뢰 후 실행, Gradle source set, 로컬·복제·WSL·링크, 변경 재동기화 |
| [프로젝트 열기·이동·닫기](https://www.jetbrains.com/help/idea/2026.3/open-close-and-move-projects.html) | IMP-002·007 | Home 그룹, 최근 항목, 창 전환, 닫기 범위와 재열기 |
| [Eclipse 가져오기](https://www.jetbrains.com/help/idea/2026.3/import-project-from-eclipse-page-1.html) | IMP-012 | 작업공간 선택, 메타데이터 위치, 테스트 소스·코드 스타일·SDK |
| [Git 저장소 복제](https://www.jetbrains.com/help/idea/2026.3/set-up-a-git-repository.html) | IMP-017·020~022 | 여러 진입점, 얕은 복제·추후 기록 확장, 서브모듈·신뢰·모델 선택 |
| [GitHub Enterprise 계정](https://www.jetbrains.com/help/idea/2026.3/set-up-a-github-account.html) | IMP-019 | 서버 호스트·토큰·만료 복구·복수 계정 |
| [프로젝트 신뢰](https://www.jetbrains.com/help/idea/2026.3/project-security.html) | IMP-009 | Safe Mode의 빌드·VCS·DB 제한, 폴더 신뢰, 나중에 신뢰 |

공식 본문과 원본 설치본 입력은 다른 근거다. 이번 7개에서 원본·Rocketbrain 설치본을 같은 입력으로 수락한 화면은 **0개**다. 다음에는 Craft Anything CLI와 격리 설치본에서 진입·조건·취소·오류·성공·재열기를 각각 기록한다.
