# Desktop 0.155.2 격리 설치 후보

2026-12-07. 0.155.1 설치본에서 `Navigate`가 보이지 않은 원인은 최상위 메뉴 제목을 Code OSS가 표시하지 않는 문자열로 바꾼 데 있었다. 원본 `Go` 메뉴의 구조화된 제목을 유지하면서 화면 표시만 `Navigate`로 바꾸고 중복 Home 등록을 제거했다. `Recent Projects` 하위 메뉴의 `Browse All` 명령은 Code OSS가 실제 경로를 자동 삽입하는 명령 ID를 메뉴에 직접 노출하지 않도록 별도 진입점으로 연결했다.

원본 Home `File` 최상위 화면과 대조해 빠진 6개 항목을 순서와 묶음에 추가했다. `Local History`는 기존 항목 복원 명령을 하위 메뉴로 연결했다. `Reload All from Disk`, `Save File as Template…`, `Export`의 하위 동작, `Print…`, `Power Save Mode`는 동등한 동작을 확인하지 못해 비활성으로 표시한다. 특히 Code OSS의 단일 파일 되돌리기는 저장되지 않은 편집을 버릴 수 있으므로 `Reload All from Disk`에 연결하지 않았다. `Export` 하위 메뉴의 원본 내용과 각 항목의 실행 결과는 아직 관찰하지 못했다.

소스에서 Home `File`·사용자 메뉴 설정·최근 프로젝트 하위 메뉴 집중 시험 **5/5**, Workbench·Java Home 전체 **402/402 통과**. DataGrip 35개 경로 감사에서는 Java Home의 비활성 `Print…` 표시를 DataGrip 인쇄 구현으로 계산하지 않도록 조사 범위를 구분했다. 0.305.2 VSIX는 41개 파일·내용·ZIP CRC 검사를 통과했고 SHA-256은 `5262622b897f41f543834aa5b7c125d63ea02bd3165b560aa84622129c20c0fe`다. 0.155.2 설치 파일 SHA-256은 `cb90390d6d09f15028cedae97173b7ef4b8386d0bb91b00802db072a021852da`다. 새 격리 폴더의 표식과 Desktop 0.155.2·내장 확장 0.305.2, 설치본 Workbench SHA-256 `feecb8400ad8a169f418bdd6b1091b25cb14357fc247be43d4dc25eafbfaa5dc` 및 확장 번들의 소스 빌드 일치를 확인했다. 일반 설치 등록은 바뀌지 않았다. 설치본 화면 입력은 별도 확인 후 기록한다. 원본과 설치본의 동일 조건 P0 화면 관문 수락은 **0/322**이고 공개 릴리스는 게시하지 않는다.
