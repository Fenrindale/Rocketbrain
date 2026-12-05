# DataGrip Keymap·Menus and Toolbars 행별 요구 후보

2026-12-05. 저장된 [DataGrip 2026.3 공식 UI Reference 라벨 목록](datagrip-ui-reference-controls-20261203.json)의 Keymap **13행**과 Menus and Toolbars **6행**을 [행별 원장](datagrip-keymap-menu-control-requirements-20261205.json)으로 분리했다. `DG-KM-001..013`, `DG-MT-001..006`은 각 공식 표의 순서에 고정된 후보 ID다. 각 행은 원본 URL·해시·표 위치·라벨, 현재 Rocketbrain Settings 화면의 대응 상태, 원본·설치본 관찰 상태와 일곱 비교 관문을 보존한다.

공식 표의 첫 열 라벨만 수집됐으므로 각 행이 실제 조작 가능한 컨트롤인지, 원본의 활성 조건·팝업·결과가 무엇인지는 원본 앱 입력 전까지 알 수 없다. 현행 Rocketbrain 소스에는 `Settings > Keymap`과 `Settings > Appearance & Behavior > Menus and Toolbars`가 있다. Keymap은 고정 Windows 스킴 문구, 검색, 개별 단축키 추가·변경·삭제·초기화와 일반 충돌 경고를 제공한다. 원본 표의 스킴 복제·이름 변경·전체 펼치기·시스템 단축키 충돌 표시·국가별 키 배열 같은 별도 컨트롤은 이 Settings 페이지에서 찾지 못했다. Menus and Toolbars에는 등록된 Main Menu·Main Toolbar 행동의 Add·Remove·Edit Icon·Move Up·Move Down·Restore Actions 경로가 있다. 이들이 원본과 같은 위치·대상 범위·팝업·저장 결과인지는 아직 확인되지 않았다.

후보 **19행×7칸 = 133개 관문은 모두 대기**이며 정식 P0 화면 322관문에 더하지 않는다. Windows 잠금 해제 알림 뒤 Craft Anything CLI로 원본의 실제 페이지·선택·취소·적용·재시작 결과를 캡처하고, 같은 조건으로 격리 Rocketbrain 설치본을 재생해 행별 상태를 판정한다. 원장 검사기는 `node scripts/check-keymap-menu-control-ledger-099.mjs`다. 저장된 공식 표 행이나 현재 Settings 소스 영역이 바뀌면 원장을 다시 검토하도록 실패한다.
