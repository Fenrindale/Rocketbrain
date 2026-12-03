# DataGrip 기본 프로젝트의 파일 기반 첨부 목록: 0.57 소스 후보

공식 [첫 실행](https://www.jetbrains.com/help/datagrip/2026.3/run-for-the-first-time.html)은 설정 선택 뒤 `default` 프로젝트와 Welcome 탭이 나타나고, 열린 프로젝트를 모두 닫으면 다시 기본 프로젝트로 돌아간다고 설명한다. [빠른 시작](https://www.jetbrains.com/help/datagrip/2026.3/quick-start-guide.html)은 프로젝트를 데이터 소스·스크래치 파일·첨부 디렉터리의 묶음으로 설명한다. [프로젝트 관리](https://www.jetbrains.com/help/datagrip/2026.3/create-open-and-move-projects.html)는 새 프로젝트·열기 뒤 Attach/New Window/This Window 선택과 Files 도구창의 첨부 결과를 설명한다. 실제 `default`의 디스크 형식과 경로는 공식 문서에서 확인하지 못했다.

Rocketbrain의 폴더 없는 DataGrip 창은 이제 앱 소유 저장소에 `datagrip-default-project.json`을 만들고 첨부 디렉터리 목록을 기록한다. Open/New/Attach에서 **Attach**를 선택하면 현재 빈 창의 기본 프로젝트에 디렉터리를 추가하며, Files 트리의 `default` 아래에 표시한다. 콘솔과 스크래치는 기존 앱 소유 파일을 그대로 사용해 `Scratches and Consoles` 아래에 표시한다. 첨부 항목의 **Detach Directory from Project**는 확인 뒤 목록에서만 지우며 원본 디렉터리의 파일은 지우지 않는다. 다른 프로젝트 폴더를 열거나 모두 닫아 빈 DataGrip 창으로 돌아오면 같은 기본 첨부 목록을 다시 읽는다.

기록은 정규 로컬 파일과 디렉터리만 사용하고, 첨부 경로는 절대경로·중복·링크·앱 저장소 내부 여부를 확인한다. 잘못된 기록은 자동으로 덮어쓰지 않고 오류를 드러낸다. 이 구현은 Rocketbrain 자체 저장 형식이며 JetBrains의 프로젝트 파일을 복사하거나 해석하지 않는다.

**남은 범위:** 데이터 소스는 아직 기본 프로젝트 기록에 소유되지 않으며, 열린 일반 프로젝트와 기본 프로젝트 사이의 데이터 소스 분리·이동도 없다. 기본 프로젝트 자체를 Code OSS 작업공간 폴더로 열지 않으므로 Git 활성화는 기존처럼 실제 프로젝트 폴더를 요구한다. 원본의 프로젝트 대화창·재시작 결과·팝업 배치, 다중 창의 동시 첨부 변경과 기존 프로젝트 재개 정책은 설치본에서 대조하지 않았다. 이 경로만으로 DataGrip 기본 프로젝트 전체나 `P0-SCREEN-032/033`을 완료로 판정하지 않는다.

헤드리스 시험은 새 저장소 기록 생성, 빈 창의 Attach/Detach, 파일 보존, 손상 기록 거부, 첨부 목록·스크래치 파일의 새 인스턴스 복원을 확인한다. Windows 잠금 해제 알림 전이라 원본과 Rocketbrain 설치본의 화면 입력은 0건이며 화면 동일 조건 수락은 **0/315**다.
