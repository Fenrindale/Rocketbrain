# IntelliJ 기존 소스 프로젝트 생성: 마법사 요구사항과 0.43 소스 간격

후속 0.43 소스 `836b88e2`는 File > New와 Find Action의 전용 진입, 폴더 선택, 외부 모델·일반 소스 첫 분기, 취소·변경 감지를 추가했다. 선택 결과는 `awaiting-configuration`이며 이 문서의 이름·루트·라이브러리·모듈·SDK 후속 페이지와 설치본 비교는 아직 완료되지 않았다. [첫 단계 구현 범위](idea-existing-sources-first-step-043.md)를 별도로 기록했다.

후속 소스 `d9d28365`는 일반 소스의 이름·위치·형식과 소스 루트 선택 화면을 초안으로 추가했다. [구성 화면 범위](idea-existing-sources-configuration-043.md)대로 실제 생성과 라이브러리·모듈·SDK·프레임워크 단계는 남는다.

후속 생성 소스는 [기존 소스 생성 범위](idea-existing-sources-creation-045.md)에 기록했다. 일반 Java 소스의 단일 모듈·로컬 JAR·설정된 SDK에 한해 실제 Create와 JDT 가져오기 인계를 구현하고, 격리된 JDT LS에서 생성 프로젝트의 루트와 JAR 인식을 확인했다. 원본 마법사와 Rocketbrain 설치본의 동일 조건 화면 비교는 아직 미실시이므로 이 문서의 기존 관찰 판정을 완료로 바꾸지 않는다.

2026-12-03. 기준 소스는 Rocketbrain `691b57d3`의 `src/java/project-import.js`, `src/java/project-import-vscode.js`, `desktop/workbench/rocketbrainTitlebar.ts`다. 원본 UI는 설치된 IntelliJ IDEA 2026.3의 공개 화면과 입력 결과만 근거로 삼았다. 잠긴 Windows 화면에는 새 입력을 보내지 않았다. 이 문서는 원장의 완료 상태를 바꾸지 않는다.

## 근거 범위

- **원본 직접 관찰:** Home의 `Open`·`New`·`Clone Repository` 배치, `Open`을 누른 뒤 Windows `Open File or Project` 선택창, 별도 명령줄 진입에서 Maven/Eclipse 두 후보의 `Open or Import Project` 창, 단일 POM 명령줄 진입의 신뢰 창과 일부 키 입력 결과. Home Open의 후속 기록은 0.43 작업 분기의 `docs/idea-import-home-open-direct-observation-20261203.md`에 있고, 이 기준 분기에는 [모델 선택 기록](idea-import-model-choice-observation-20261203.md)과 [신뢰 입력 기록](idea-trust-cli-input-observation-20261203.md)이 있다. **File > New > Project from Existing Sources에서 시작한 마법사의 페이지와 버튼은 직접 관찰하지 않았다.** Home Open이나 명령줄 Open의 화면을 이 마법사 관찰로 대체하지 않는다.
- **공식 문서만 확인:** [IntelliJ IDEA 2026.3 Import projects](https://www.jetbrains.com/help/idea/import-project-or-module-wizard.html)는 Home의 `Ctrl+Shift+A` 검색 및 열린 프로젝트의 File > New > Project from Existing Sources 진입, 디렉터리 선택, 외부 모델과 일반 소스의 두 분기를 설명한다. 일반 소스는 이름·위치·형식 → 소스 루트 → 라이브러리 → 모듈 → SDK → 프레임워크 선택 → Create 순서다. 이 문서의 설명은 설치본 입력 결과가 아니다.
- **Rocketbrain 소스만 확인:** 0.43에는 `Open Project`, `Import Project`, 다중 빌드 모델 검토, 신뢰·JDK 안내, JDT 가져오기/소스 발견 경로가 있다. 아래의 구현 상태는 설치본 동등성 검증이 아니다.

## 단계별 대조

| 단계 | 원본 근거 | Rocketbrain 0.43 소스 상태 | 남은 수락 조건 |
| --- | --- | --- | --- |
| 진입·디렉터리 | 공식 문서: Home Find Action 또는 File > New > Project from Existing Sources, 이어서 폴더 선택. 정확한 진입은 직접 미관찰. | Home의 `Open`과 상단 프로젝트 메뉴의 `Import Project…`는 있으나 해당 File > New 항목/명령과 전용 경로는 없다. `importProject`는 `Open an Existing Java Project` 선택기를 연다. | 두 진입이 같은 마법사에 도달하고 파일 선택·취소 후 기존 창이 유지되는지 원본과 같은 입력으로 비교. |
| 모델 분기 | 공식 문서: `Import project from external model` 또는 `Create project from existing sources`; Eclipse는 Next, Maven/Gradle은 Create. 명령줄 Open의 Maven/Eclipse 라디오 창만 별도로 직접 관찰. | `reviewProjectSelection`이 Maven/Gradle/Eclipse 후보를 찾는다. 다중 모델 선택 UI는 **Open or Import Project** 용도로 있다. 빌드 모델이 있으면 소스 경로를 선택할 수 없고, 빌드 모델이 없으면 소스를 자동 선택한다. | 전용 분기 화면, 모델별 Next/Create, 선택 변경·취소, 후보 없는 폴더를 판정. Open의 모델 후보 팝업과 구분. |
| 이름·위치·형식 | 공식 문서: 일반 소스 분기의 첫 설정 페이지. 같은 위치를 고르면 `.idea`/`.iml` 덮어쓰기 확인. 직접 미관찰. | 폴더 이름으로 `review.name`을 만들지만 프로젝트 이름·출력 위치·형식을 입력받거나 설정 충돌을 확인하지 않는다. | 입력 유효성, 같은 경로/다른 경로, 덮어쓰기 Yes/No와 기존 소스·설정 보존. |
| 소스 루트 | 공식 문서: 후보 디렉터리를 선택하고 Next. 직접 미관찰. | 정적 `sourceCandidates` 미리보기와 JDT가 보고한 실제 루트 표시, 별도 수동 Sources Root 명령은 있다. 마법사 단계의 후보 선택은 없다. | 여러 루트를 선택·해제한 결과가 모듈과 편집기 탐색에 반영되는지 검사. |
| 라이브러리 | 공식 문서: 라이브러리 선택, Merge/Split, Next. 직접 미관찰. | 가져오기 검토 문구에 라이브러리 수/선택 단계가 없고 빌드 모델의 의존성은 JDT에 위임한다. | 로컬 jar 후보, 선택·병합·분할, 누락/충돌 및 재열기 결과. |
| 모듈 | 공식 문서: 모듈 선택, Merge/Split, Next. 직접 미관찰. | Maven/Gradle의 정적 중첩 모듈 검토와 JDT 관찰 경로는 있다. 일반 소스의 모듈 구성 페이지는 없다. | 일반 소스의 다중 모듈 선택·병합·분할과 Project Structure 결과. |
| SDK·후속 프레임워크 | 공식 문서: 기존 SDK 선택/새 SDK 추가 후 Next, 검출된 프레임워크 지원을 고르고 Create. 직접 미관찰. | 전역 Java 엔진 JDK와 설정된 실행 JDK 개수만 검토 화면에 표시한다. 프로젝트 SDK 지정이나 프레임워크 단계는 없다. | 프로젝트별 SDK 유무·추가·선택, 언어 엔진/프로젝트 SDK 구별, 프레임워크 선택 결과. |
| 뒤로·취소·오류 | 공식 문서에는 각 페이지의 Next와 덮어쓰기 Yes가 기술돼 있다. Back/Cancel, 충돌·오류의 실제 동작은 원장 수락 항목이며 직접 미관찰. | 기존 Quick Pick·모달·진행 취소 처리는 있으나 단계별 초안 보존/Back이 없다. | 각 단계 Back/Cancel에서 이전 선택과 열린 프로젝트가 보존되는지, 경로 권한·누락 SDK 오류를 어느 페이지에서 복구하는지 판정. |
| 생성·재시작 | 공식 문서: 선택한 소스 구성으로 Create. 원본 생성 후 트리·재시작 결과 직접 미관찰. | 일반 소스는 Java 파일 하나를 열어 JDT 발견을 기다린다(`observeExistingSources`). 이것은 사용자 지정 프로젝트 생성과 다르다. | 모듈·루트·라이브러리·SDK·최근 프로젝트가 실제 생성/재열기에 남는지 원본과 설치본을 같은 표본으로 비교. |

## 원장 연결과 다음 구현 단위

원장의 정식 작업 흐름은 `IDEA-WF-MODEL-IMPORT-001`, `IDEA-WF-SOURCE-IMPORT-001`이며, 화면은 `P0-SCREEN-026`이다. 원장 연결 ID는 외부 모델 분기 `IDEA-042/069/070/071/118`, 일반 소스 분기 `IDEA-042/051/071/118`이다. `IDEA-051`은 원장에 실린 교차 연결이며 이 마법사 구현을 뜻하지 않는다. `IDEA-WF-IMPORT-001`은 분해 전 별칭이므로 새 완료 건수로 세지 않는다. [원장 정의](requirements-coverage-ledger-20261202-workflowGroups-0001.json), [P0 화면 계약](requirements-coverage-ledger-20261202-p0ScreenContracts-0001.json), [연속 여정 J08](idea-import-navigation-journey-audit-20261203.md)를 따른다.

**가장 작은 독립 구현 단위:** `File > New > Project from Existing Sources…`와 Home Find Action이 같은 전용 명령으로 들어가게 한다. 폴더 선택 뒤 `Import project from external model` / `Create project from existing sources` 선택 페이지를 제공한다. 취소 시 디스크·작업공간·최근 목록에 아무 변경도 남기지 않고, 선택한 분기와 검토한 폴더의 정체성을 다음 단계에 전달한다. 기존 Open/Import 명령과 `Open or Import Project` 후보 팝업은 별도 흐름으로 유지한다. 이 단위는 공식 문서 근거로 만들 수 있지만 원본 2026.3 설치본의 실제 배치·초점·버튼 동작은 잠금 해제 후 직접 대조해야 수락할 수 있다.

단위 테스트는 (1) File > New/Find Action 양쪽 명령 연결, (2) Maven·Gradle·Eclipse·빌드 파일 없는 Java 폴더의 분기와 기본값, (3) 취소·Esc 때 파일/작업공간 무변경, (4) 폴더 또는 모델 파일 변경 시 검토 무효화, (5) 선택 분기가 후속 페이지로 전달되는지 확인한다. 설치본 검사는 같은 합성 폴더로 원본과 Rocketbrain에서 진입→선택→취소를 각각 눌러 `P0-SCREEN-026`의 관문별 증거로 남긴다. 이후 이름·위치·형식 페이지부터 생성·재시작까지 차례로 연결한다.
