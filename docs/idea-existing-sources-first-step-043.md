# Project from Existing Sources: 첫 단계 구현 범위

2026-12-03. 이 변경은 [기존 소스 가져오기 간격 조사](idea-existing-sources-wizard-gap-20261203.md)의 첫 단위다. File > New > Project from Existing Sources…와 Find Action의 동일 명령을 연결한다. IntelliJ IDEA 2026.3 설치본에서 이 마법사 자체의 페이지는 아직 직접 관찰하지 못했다. 메뉴 위치와 두 분기는 IntelliJ 공식 2026.3 문서에 근거한다.

선택창은 로컬 폴더만 받고, 이어서 외부 모델(Maven·Gradle·Eclipse 후보) 또는 기존 소스 생성을 고르게 한다. 선택 전에 폴더와 모델 파일을 검토하고, Next 시점에 다시 검사한다. 선택 결과는 `awaiting-configuration`으로 반환하며 다음 설정 단계에 쓸 폴더, 분기, 모델 식별자, 검토 ID를 포함한다. 폴더 선택 취소, 모달 Cancel·Escape, 검토 중 파일 변경은 프로젝트 열기·동기화·최근 프로젝트 기록으로 이어지지 않는다. 기존 Open Project와 Import Project 흐름은 건드리지 않는다.

검사: `src/java/project-import.test.js`와 `test/desktop-workbench.test.js` 합계 161개 통과. Find Action의 명령 노출 검사 1개 통과. `node scripts/build.js`와 tracked publication audit 통과. 설치본의 실제 메뉴, 팝업 위치·초점·키 입력은 Windows 잠금 해제 후 원본과 같은 합성 폴더로 비교해야 한다.

다음 단계는 일반 소스의 이름·위치·형식, 소스 루트, 라이브러리, 모듈, SDK, 프레임워크 페이지와 외부 모델의 Create/Next 결과다. 현재 Next는 설정 단계로 진행하지 않으며 이 경로의 가져오기 완료나 IntelliJ 동등성으로 계산하지 않는다. 요구사항 ID는 `IDEA-WF-MODEL-IMPORT-001`, `IDEA-WF-SOURCE-IMPORT-001`, `P0-SCREEN-026`이다.
