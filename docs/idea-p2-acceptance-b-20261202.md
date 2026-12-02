# IntelliJ P2 후반·P3 수용 기준

IntelliJ IDEA 2026.3의 공식 후보에서 P2 배열의 마지막 32개와 P3 전체 3개를 정리했다. 각 후보의 진입 위치·활성 조건·팝업·입력과 취소·오류·성공·재시작 결과는 [7단계 JSON 원장](idea-p2-acceptance-b-20261202.json)에 있다. 공식 문서 근거와 원본 설치본 직접 관찰을 분리한다.

**이번 기록에서 원본 전체 흐름 검증 0개, Rocketbrain 설치본 동등성 검증 0개**다. 문서로 결정할 수 없는 결과는 원본 앱에서 직접 확인할 단계로 남겼다.

| 요구 ID | 우선 | 작업 흐름 | 첫 공식 근거 | 원본에서 첫 재생할 진입 |
| --- | --- | --- | --- | --- |
| `IDEA-OFFICIAL-GAP-062` | P2 | 외부 Language Server 연결·파일 매핑 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/language-servers.html.md) | Language Servers 설정 진입 |
| `IDEA-OFFICIAL-GAP-063` | P2 | TextMate 문법 번들 가져오기 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/textmate.html.md) | Editor > TextMate Bundles 진입 |
| `IDEA-OFFICIAL-GAP-066` | P2 | XML에서 DTD 생성·XSD 변환 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/generating-dtd.html.md) | Tools > XML Actions > Generate DTD 진입 |
| `IDEA-OFFICIAL-GAP-067` | P2 | HTML·XML 전체 구조 검증 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/validating-web-content-files.html.md) | 편집 중 기본 진단과 전체 검증 진입 |
| `IDEA-OFFICIAL-GAP-068` | P2 | Java shebang 스크립트 실행 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/shebang-scripts.html.md) | 확장자 없는 스크립트 인식 |
| `IDEA-OFFICIAL-GAP-069` | P2 | 웹 패키지·작업 러너 통합 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/using-bower-package-manager.html.md) | package/tasks 탐색기와 명령 선택 |
| `IDEA-OFFICIAL-GAP-070` | P2 | 웹 린터·포맷터 통합 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/closure-linter.html.md) | ESLint/JSHint/JSLint/Stylelint/Prettier 구성 |
| `IDEA-OFFICIAL-GAP-071` | P2 | JavaScript 테스트 프레임워크 실행·디버깅 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/running-unit-tests-on-jest.html.md) | 테스트 탐지와 gutter·문맥 메뉴 진입 |
| `IDEA-OFFICIAL-GAP-073` | P2 | Next.js 프로젝트·라우트 개발 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/next.html.md) | 새/기존 Next.js 프로젝트 진입 |
| `IDEA-OFFICIAL-GAP-074` | P2 | Nuxt 프로젝트·라우트 개발 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/nuxt.html.md) | 새/기존 Nuxt 프로젝트 진입 |
| `IDEA-OFFICIAL-GAP-075` | P2 | Tailwind CSS 클래스 지원 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/tailwind-css.html.md) | 설정 파일·클래스 인식 |
| `IDEA-OFFICIAL-GAP-076` | P2 | 저작권 프로필과 파일 헤더 적용 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/copyright.html.md) | Copyright 프로필·범위 설정 |
| `IDEA-OFFICIAL-GAP-081` | P2 | Presentation Assistant 명령·단축키 팝업 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/presentation-assistant.html.md) | View > Appearance 토글 |
| `IDEA-OFFICIAL-GAP-083` | P2 | GitHub fork 생성·upstream 동기화 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/fork-github-projects.html.md) | 원본 저장소 fork·복제 |
| `IDEA-OFFICIAL-GAP-084` | P2 | 커밋 이슈 링크 규칙 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/handling-issues.html.md) | Issue Navigation 정규식·URL 템플릿 |
| `IDEA-OFFICIAL-GAP-085` | P2 | GitHub Gist·GitLab Snippet 공유 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/share-code-with-gists.html.md) | 소스·파일·폴더·콘솔에서 공유 진입 |
| `IDEA-OFFICIAL-GAP-089` | P2 | XML 인스턴스·XSD 상호 생성 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/generating-instance-document-from-xml-schema.html.md) | Tools > XML Actions에서 두 생성 대화창 |
| `IDEA-OFFICIAL-GAP-091` | P2 | Markdown 편집·미리보기 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/markdown.html.md) | 전용 편집·서식·링크/이미지 삽입 |
| `IDEA-OFFICIAL-GAP-093` | P2 | Shell 스크립트 편집·검사·실행 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/shell-scripts.html.md) | .sh 완성·문서·rename |
| `IDEA-OFFICIAL-GAP-094` | P2 | XML 전용 리팩터링 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/xml-refactorings.html.md) | Refactor > XML Refactorings 진입 |
| `IDEA-OFFICIAL-GAP-104` | P2 | 편집기 Command Completion | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/command-completion.html.md) | 편집 문맥에서 command completion 진입 |
| `IDEA-OFFICIAL-GAP-105` | P2 | 로컬 모델 Full Line Completion | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/full-line-code-completion.html.md) | Inline 완성 설정·언어별 활성화 |
| `IDEA-OFFICIAL-GAP-106` | P2 | 편집기 매크로 기록·편집·재생 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/using-macros-in-the-editor.html.md) | Edit > Macros 시작·중지·이름 부여 |
| `IDEA-OFFICIAL-GAP-107` | P2 | RegExp Search Inspection 사용자 정의 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/regex-search-and-replace-inspections.html.md) | Inspections > Add RegExp Search Inspection |
| `IDEA-OFFICIAL-GAP-111` | P2 | Smart Keys의 괄호·인용부호 자동 짝 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/completing-punctuation.html.md) | Smart Keys 개별 토글 |
| `IDEA-OFFICIAL-GAP-114` | P2 | Kubernetes Pod 원격 디버깅 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/debugging-in-kubernetes.html.md) | Pod 선택·ephemeral/agent 디버그 진입 |
| `IDEA-OFFICIAL-GAP-116` | P2 | 브라우저·Node Live Edit와 실제 DOM 검사 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/live-editing.html.md) | 디버그 세션에서 편집 즉시 반영 |
| `IDEA-OFFICIAL-GAP-117` | P2 | CSS 전처리 컴파일과 File Watcher | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/transpiling-sass-less-and-scss-to-css.html.md) | 전처리기/File Watcher 템플릿 설정 |
| `IDEA-OFFICIAL-GAP-123` | P2 | 프로젝트 이미지 미리보기·외부 편집 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/view-images-in-ide.html.md) | Project 트리와 이미지 참조에서 열기·Quick Definition 팝업을 확인한다. |
| `IDEA-OFFICIAL-GAP-125` | P2 | Learn 도구창의 IDE 기능 교육 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/feature-trainer.html.md) | View > Tool Windows > Learn 및 Help > Learn IDE Features 진입을 확인한다. |
| `IDEA-OFFICIAL-GAP-128` | P2 | HTTP Client CLI로 .http 요청·테스트 실행 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/http-client-cli.html.md) | CLI 또는 컨테이너에서 .http 파일을 실행하고 환경·비밀 변수 선택을 확인한다. |
| `IDEA-OFFICIAL-GAP-132` | P2 | Swing GUI Designer 폼 설정과 생성 산출물 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/gui-designer.html.md) | Swing GUI form 생성·열기와 레이아웃 매니저 선택 |
| `IDEA-OFFICIAL-GAP-072` | P3 | CSS·JavaScript 압축 산출물 생성 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/compressing-css.html.md) | minifier 설정과 원본 파일 선택 |
| `IDEA-OFFICIAL-GAP-078` | P3 | 텍스트 기본 방향 설정 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/text-direction.html.md) | 편집기 텍스트 방향 설정 진입 |
| `IDEA-OFFICIAL-GAP-126` | P3 | 레거시 프로젝트 형식을 디렉터리 기반으로 변환 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/creating-and-managing-projects.html.md) | .ipr 프로젝트를 열고 현재 파일 기반 형식을 확인한다. |

## 판정 순서

1. 원본 IntelliJ 설치본에서 같은 프로젝트·플러그인·설정 조건으로 진입점부터 재시작 결과까지 기록한다.
2. Rocketbrain 설치본에서 같은 위치·팝업·입력 결과를 재생하고 취소·오류·성공 결과를 비교한다.
3. 공식 문서 URL과 본문 해시는 요구사항 근거로만 사용하고 설치본 동등성 완료로 세지 않는다.
