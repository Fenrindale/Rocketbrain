# DataGrip File Colors: 소스 연결 범위

2026-12-05. 기준은 DataGrip 2026.3의 [File Colors 설정](https://www.jetbrains.com/help/datagrip/2026.3/settings-file-colors.html)과 [Scopes and file colors](https://www.jetbrains.com/help/datagrip/2026.3/configuring-scopes-and-file-colors.html)다. 원본 설치본 또는 Rocketbrain 설치본의 새 입력 결과는 아니다.

DataGrip 모드의 `Settings > Appearance & Behavior > File Colors`에 `Enable file colors`, `Use in editor tabs`, `Use in project view`, `Manage Scopes…`, `Configure colors`의 로컬 목록을 배치했다. 로컬 목록에서 Scope 추가·제거, 색 선택, 위·아래 순서 변경을 Settings `Apply` 또는 `OK` 전까지 초안으로 둔다. `Cancel`은 초안을 버린다. 색은 현재 프로젝트의 앱 로컬 저장소에만 저장해 프로젝트 파일이나 VCS에 기록하지 않는다. 파일이 여러 Scope에 속하면 목록에서 마지막으로 일치한 색을 고른다.

이 소스만 사용할 때는 첨부 프로젝트 파일의 기본 `Files` Scope가 동작한다. 명명된 Scope의 선택과 판정은 별도 Scopes 소스가 등록하는 `rocketbrain.db.fileScopesState`·`rocketbrain.db.fileScopeMatches` 명령이 합쳐지면 활성화된다. 일치 판정 중 Scope revision이 바뀌거나 명령이 없으면 잘못된 색을 표시하지 않는다. 현재 화면 결과는 **활성 편집기 그룹의 활성 파일 탭 배경색**에 한정한다. `Use in project view`와 `Share through VCS`는 비활성으로 표시하고, Files 트리·검색 결과 배경, 비활성 탭 전체 색상, 공유 설정은 남겨 둔다. `Manage Scopes…`는 같은 Settings 창의 Scopes 페이지가 등록될 때 그 페이지로 전환한다.

Workbench·확장 프로필 시험 **294/294**, 확장 빌드, 공개 파일 감사와 diff 검사가 통과했다. 테스트는 Apply/Cancel·재열기, 저장 전 탭 미변경, 활성 탭 색 적용, 명명된 Scope 우선순위와 stale 판정 시 색 제거를 확인한다. DataGrip 화면 후보 `DG-UIREF-SCREEN-104-SETTINGS_FILE_COLORS`의 제한된 소스 경로이며, 원본·설치본 동일 입력 수락은 아직 **0/25**다.
