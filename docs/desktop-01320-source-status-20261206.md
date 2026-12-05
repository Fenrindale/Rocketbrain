# Desktop 0.132.0 소스 상태

2026-12-06. 내장 확장 0.283.0. 이번 변경은 프로젝트 템플릿과 DataGrip 파일 Copy의 진입·입력·결과를 연결하고, IntelliJ 설정 컨트롤의 개별 수락 계약을 작성했다. 원본 IntelliJ IDEA/DataGrip과 Rocketbrain 설치본의 같은 입력 비교는 아직 없다.

- [IntelliJ 추가 후보 103그룹](idea-p1-traceability-gaps-131.json)은 제한된 소스 경로 7개, 전용 표식 미발견 14개, 소스 경로 미판정 82개다. 설정 컨트롤 226행 중 [우선 25행](idea-priority-control-acceptance-132.json)에 개별 7관문 계약을 작성했다. 계약 작성은 설치본 검증이 아니다.
- [DataGrip UI 미연결 593행](datagrip-orphan-control-ledger-131.json) 중 5행에 제한된 소스 경로와 개별 7관문 계약을 연결했다. 531행은 행별 소스 경로 미확인, 57행은 버튼이 아닌 매크로 참조다. 20행은 텍스트 이름이 없어 원본 화면 관찰이 필요하다.
- [GitHub Enterprise Clone→Java Import](enterprise-clone-import-acceptance-132.json)의 진입, 계정, 저장소 선택, 복제, 열기·신뢰, Java 가져오기, 탐색·복구를 각각 수락 단계로 분리했다. 사용자에게 발생한 첫 실패 단계는 아직 모른다. 비공개 대형 Gradle 프로젝트의 기존 폴더 열기와 직접 Clone UI 성공은 별개의 결과다.
- [프로젝트 템플릿](idea-project-templates-source-132.md)은 File > New Projects Setup에서 전체 프로젝트 저장·관리, File > New Project의 Templates 선택·생성을 연결했다. 저장소 내부에 새 프로젝트를 만드는 경로와 복사 중 바뀐 junction을 차단했고, 중첩 리소스의 `build` 폴더를 보존한다. 모듈만 저장하기와 placeholder 치환은 남아 있다.
- [DataGrip Copy 대화상자](datagrip-copy-dialog-source-132.md)는 Files, 편집기 탭, Refactor 메뉴의 진입과 New name·To directory·Open in editor를 연결했다. 클릭한 편집기 탭의 URI를 사용하고, 동시 생성된 대상 파일을 덮어쓰지 않는다. 디렉터리 복사 오류가 나면 부분 경로를 표시하고 남긴다. 디렉터리의 Open in editor는 현재 편집기 대신 Files 트리에서 선택한다.

수정 전 병합 소스 시험은 **413건 중 412건 통과·1건 Windows 링크 권한으로 건너뜀**이었다. 수정 뒤 Copy·Files 시험 **17건 통과·1건 건너뜀**, 템플릿 시험 **8/8**, 관련 Workbench UI 시험 **5/5**, 확장 빌드, 원장 재생성 검사, VSIX 41개 파일 내용·CRC 및 [격리 설치본 해시 검사](desktop-01320-package-candidate-20261206.md)가 통과했다. 수정 뒤 전체 413건을 다시 실행했다는 뜻은 아니다.

기존 216행 상태 **구현 182·부분 16·미구현 6·호스트 제공 12**는 이번에 변경하지 않았다. 이 집계는 제품 전체 동등성 점수가 아니다. 원본과 설치본의 같은 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. 다음은 Windows 잠금 해제 알림 뒤 정확한 실행 파일·PID·창을 확인하고 Craft Anything CLI로 Java Ctrl+클릭, Enterprise Clone→Import, DataGrip Copy·Settings·결과 그리드를 원본과 설치본에서 각각 관찰하는 일이다.
