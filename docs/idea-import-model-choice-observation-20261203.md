# IntelliJ 프로젝트 모델 선택 창 관찰

2026-12-03에 Craft Anything CLI `0.6.1`을 클린룸 모드로 사용했다. 저장소 안의 작은 Maven 시험 프로젝트를 공개 저장소에서 제외되는 별도 폴더에 복사하고, 사용자 프로필과 분리된 IntelliJ IDEA 2026.3 프로필로 해당 폴더 경로를 열었다. 실행한 원본은 캡처 후 종료됐다.

증거 `ev_11f74126a5c7818aa96c8154d40ed8b4c0997a7cbd84b51baa743ad5f7c0488e`의 371×210 화면 제목은 **Open or Import Project**다. 본문은 해당 폴더에서 프로젝트 구성 **2개**를 찾았다고 알리고, **Open as** 아래 **Maven project**를 기본 선택, **Eclipse project**를 대안으로 표시한다. 아래에는 **OK**, **Cancel**, 도움말 버튼이 있다. 원시 PNG는 제외된 `research/captures/idea-project-20261203.png`에 있다.

CLI 인자로 폴더를 열었으므로 Home 또는 File 메뉴의 클릭 진입은 관찰하지 않았다. 두 모델을 바꾸거나 OK/Cancel을 눌러 뒤따르는 신뢰·JDK·동기화 화면으로 진행하지도 않았다. `IDEA-WF-IMPORT-001`의 `dialogOrPopup` 관문 전체를 완료로 표시하지 않는다. 이 한 화면은 모델 후보 선택 단계의 위치·문구·기본값에 한정한 원본 관찰이다.
