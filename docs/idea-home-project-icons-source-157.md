# IntelliJ Home 최근 프로젝트 아이콘: 소스 경로

2026-12-06. [IntelliJ IDEA 2026.3 공식 문서](https://www.jetbrains.com/help/idea/2026.3/open-close-and-move-projects.html#change-the-project-icon)는 Home의 최근 프로젝트를 우클릭해 **Set Custom Project Icon**을 열고 SVG를 선택·적용하거나 **Delete**로 제거하는 흐름을 설명한다.

Rocketbrain Home의 각 최근 프로젝트 우클릭 메뉴에 같은 항목을 추가했다. 대화상자에서 **Choose SVG…**로 로컬 SVG를 선택하면 미리보기가 바뀌고, **OK**가 적용한다. **Cancel**은 기존 아이콘을 유지한다. **Delete** 후 **OK**를 누르면 기본 폴더 아이콘으로 돌아간다. 그룹 안의 프로젝트에도 같은 메뉴가 적용된다.

선택 파일은 파일 서비스의 256 KiB 읽기 제한을 적용한다. XML을 파싱해 정적 SVG 요소와 속성만 받아들이고, 외부 참조·스크립트·스타일·삽입 이미지를 허용하지 않는다. SVG 문자열을 DOM에 삽입하거나 저장하지 않는다. 브라우저 이미지 디코더로 읽은 뒤 64×64 캔버스의 PNG로 바꾸고, 크기를 제한한 PNG 데이터만 최근 프로젝트 키별로 프로필 저장소에 저장한다. 최대 100개 아이콘을 보관한다.

`test/desktop-workbench.test.js`의 헤드리스 시험은 우클릭 진입, SVG 선택, 미리보기, 취소, 적용, 재시작 복원, 삭제, 위험 요소·큰 파일 거부를 확인한다. 원본 IntelliJ와 Rocketbrain 설치본의 실제 클릭·파일 선택·시각 결과는 Windows 잠금 해제 통보 후 비교해야 한다. 현재 아이콘은 Rocketbrain 프로필에 저장되며 프로젝트 폴더의 JetBrains 설정 파일과 동기화하지 않는다.
