# Project from Existing Sources: 구성 화면 초안

2026-12-03. 기준은 IntelliJ IDEA 2026.3의 [Import projects 공식 문서](https://www.jetbrains.com/help/idea/import-project-or-module-wizard.html)와 [첫 단계 구현](idea-existing-sources-first-step-043.md)이다. 원본 마법사의 실제 화면·초점·취소 결과는 Windows 잠금 중이라 직접 관찰하지 않았다. 이 변경은 `IDEA-WF-SOURCE-IMPORT-001`과 `P0-SCREEN-026`의 **소스 구현 범위**이며 설치본 동등성 완료가 아니다.

일반 소스 분기를 선택하면 중앙 화면에서 프로젝트 이름·위치·directory/file 형식을 고른 뒤, 검토된 소스 폴더를 체크할 수 있다. 두 화면 사이 Back은 입력값을 유지하고 첫 화면의 Back은 이전 가져오기 방식 선택으로 돌아간다. Cancel·Escape는 파일·작업공간·최근 프로젝트를 바꾸지 않는다. Next 뒤에도 반환 상태는 `awaiting-configuration`이고 선택한 초안의 `nextStep`은 `libraries`다. 이 단계는 `.idea`나 `.iml`을 작성하거나 SDK/JDT 프로젝트를 생성하지 않는다.

확장 호스트는 이름·절대 위치·출력 디렉터리·선택한 소스 루트를 별도로 검증하고, 검토 이후 원본 폴더나 모델 파일이 변했으면 초안을 거부한다. 위치는 기존 물리 디렉터리 또는 그 하위의 새 이름이어야 한다. 소스 루트 후보는 현재의 관례적 `src/main`·`src/test` Java/Kotlin/Groovy/resources 폴더이며 후보가 없으면 프로젝트 루트 하나다. 임의의 중첩 폴더 추가, 이름·위치 충돌 시 `.idea`/`.iml` 덮어쓰기 선택, 라이브러리·모듈·SDK·프레임워크 후속 페이지와 실제 Create는 다음 작업이다.

소스 검사는 `node --test src/java/project-import.test.js test/desktop-workbench.test.js`로 173건 통과했다. 여기에는 Back→분기 재진입, Cancel 무변경, 이름·위치·소스 루트 거부, 원본 폴더 변경 검사가 포함된다. 실제 원본과 Rocketbrain 설치본에서 같은 합성 폴더로 각 페이지·버튼·취소·재열기 결과를 비교해야 한다.
