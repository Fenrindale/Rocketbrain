# IntelliJ 설정 컨트롤 25행 수락 계약

2026-12-06. [기계 판독 계약](idea-priority-control-acceptance-132.json)은 [IDEA 추가 요구사항 원장](idea-p1-traceability-gaps-131.json)의 설정 컨트롤 226행 중 프로젝트 가져오기·Java/Spring 일상 작업·View 배치와 직접 연결된 25행을 고른다. 각 행에 공개 fixture와 진입점, 활성 조건, 화면, 입력·취소, 오류, 성공, 재시작·지속성의 **7관문**을 따로 썼다. 나머지 **201행은 개별 계약이 없다**.

| 공식 화면 | 계약 수 | 확인할 동작 |
| --- | ---: | --- |
| [Advanced Settings](https://www.jetbrains.com/help/idea/2026.3/advanced-settings.html) | 8 | Gradle 초기 가져오기·빌드·소스 첨부, Java 자동완성, Spring Boot 실행, 탭 더블클릭과 검색 미리보기 |
| [Appearance](https://www.jetbrains.com/help/idea/2026.3/settings-appearance.html) | 4 | Compact mode, Main menu 위치 세 가지, 도구창 바, Widescreen 배치 |
| [Editor Appearance](https://www.jetbrains.com/help/idea/2026.3/settings-editor-appearance.html) | 5 | 줄 번호, 메서드 구분선, 선택 텍스트·공백·Javadoc 표시 |
| [Editor Tabs](https://www.jetbrains.com/help/idea/2026.3/settings-editor-tabs.html) | 8 | 탭 위치·줄 수·핀 고정·닫기 버튼·미리보기·개수 제한·닫기 정책 |

설정 항목의 이름과 공식 문서가 설명한 효과는 2026.3 도움말에서 확인했다. 예를 들어 Gradle `Download sources`는 **첫 가져오기**와 이후의 일반 재동기화를 나눠 시험하고, `Attach scripts dependencies sources`는 **빌드 스크립트 의존성**의 소스 첨부를 응용 프로그램 의존성과 분리한다. `Main menu`는 Windows에서 햄버거 안쪽·툴바 병합·툴바 위쪽 세 위치 모두 메뉴 명령 접근성을 확인한다. 탭 초과 정책은 수정되지 않은 첫 탭과 수정 빈도가 낮은 탭을 별도 fixture에서 비교한다. 오류 관문 중 공식 문서에 결과가 명시되지 않은 부분은 관찰 질문으로 남겼다.

이 25행은 **수락 계획**이다. 원본 IntelliJ와 Rocketbrain 설치본의 같은 입력 관찰은 각각 **0/25**, 쌍 수락도 **0/25**다. 기존 IDEA 원장의 `page-context-only` 226행을 구현 완료로 바꾸지 않았다. Rocketbrain 소스 경로 역시 이 계약 파일에서 판정하지 않는다. 원본 UI와 설치본 비교에는 [Craft Anything CLI 절차](clean-room-cli-paired-observation.md)를 적용하고, 공개 프로젝트·동일 화면 크기·같은 설정 초기값을 쓴다. 사용자가 잠금 해제를 알릴 때까지 두 제품에 입력하지 않는다.

가장 먼저 Gradle 소스 첨부 2행, Main menu 위치, 편집기 탭 미리보기·제한, Java 자동완성·검색 미리보기의 Cancel→Apply→재시작 흐름을 같은 조건으로 기록한다. 각 관문의 원본 결과와 Rocketbrain 결과를 별도 저장한 뒤에만 수락 여부를 결정한다.

재생성 및 구조 검사는 `node scripts/build-idea-priority-control-acceptance-132.mjs --check`로 수행한다. 본문 해시와 공식 URL·컨트롤 행 ID는 JSON의 각 `reference`에 있다.
