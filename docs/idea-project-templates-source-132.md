# IDEA-CAND-109-001: 프로젝트 템플릿 저장·생성·관리

## 관찰 기준

[IntelliJ IDEA 2026.3 공식 문서](https://www.jetbrains.com/help/idea/2026.3/saving-project-as-template.html)는 `File > New Projects Setup > Save Project as Template…`, `File > New Project > Templates`, `File > New Projects Setup > Manage Project Templates… > Remove`를 같은 흐름으로 설명한다. 저장 대상은 전체 프로젝트 또는 다중 모듈 프로젝트의 한 모듈이고, 설명 서식과 매개변수 placeholder 옵션이 있다. 템플릿은 프로젝트 트리와 `.idea` 설정을 보존한다.

이번 비교는 공개 문서와 Rocketbrain 소스·자동 시험에 한정했다. 원본 제품 파일·리소스는 읽지 않았고, Windows 잠금 해제 통지가 아직 없어 원본 및 Rocketbrain 설치본 화면에는 입력하지 않았다.

## Rocketbrain 소스 계약

| 단계 | 연결된 경로와 결과 | 판정 |
| --- | --- | --- |
| 저장 진입 | Java 모드의 `File > New Projects Setup > Save Project as Template…`가 이름·설명·열린 로컬 폴더 선택 대화상자를 연다. | 소스·UI 시험 통과 |
| 저장 결과 | 신뢰한 로컬 프로젝트의 파일과 `.idea`를 Rocketbrain 전역 저장소 `projectTemplates`에 복사한다. `.git`, 종속성 캐시와 프로젝트·모듈 루트의 빌드 산출물은 제외한다. 중첩 리소스의 `build` 폴더는 보존한다. 중복 이름과 잘못된 위치를 거절한다. | 코어 시험 통과 |
| 생성 진입 | `File > New Project`의 왼쪽 `Templates` 목록에서 템플릿을 고르고 이름·위치를 입력한다. | 소스·UI 시험 통과 |
| 생성 결과 | 검토 후 새 폴더로 복사하고 기존 프로젝트 신뢰·열기 단계로 이어진다. 기존 폴더와 Rocketbrain 애플리케이션 저장소 내부 위치는 거절한다. | 코어·UI 시험 통과 |
| 관리 | `File > New Projects Setup > Manage Project Templates…`에서 선택한 템플릿을 `Remove`로 삭제한다. | 소스·UI 시험 통과 |
| 취소 | 저장·생성 중 취소는 임시 폴더를 치우며, 저장 전 Cancel은 저장 명령을 보내지 않는다. | 코어·UI 시험 통과 |

## 남은 계약

- 다중 모듈 프로젝트에서 특정 모듈만 저장하는 선택은 없다.
- `Replace parameters with placeholders`와 새 프로젝트 생성 시 Java 패키지·애플리케이션 서버 값 변경은 없다. 새 이름은 폴더 이름에 적용되지만 템플릿 내부의 `pom.xml`, `.idea` 등 텍스트는 그대로 복사된다.
- IntelliJ의 템플릿 파일 형식과 호환된다는 근거는 없다. Rocketbrain은 독립 저장 형식을 사용한다.
- SDK·라이브러리·실행 구성은 `.idea`와 빌드 파일에 적힌 내용을 복사한다. 대상 컴퓨터의 경로 해결과 실제 빌드·실행은 이 시험에서 확인하지 않았다.
- 복사 중 각 원본 파일과 상위 디렉터리의 실제 경로를 재확인하여 junction으로 외부 파일을 끌어오는 경우 저장을 중단하고 임시 복사본을 제거한다.
- 원본 설치본과 Rocketbrain 설치본의 같은 입력 쌍에 대한 위치·대화상자·재시작 보존 검증은 아직 없다. 따라서 이 후보는 **source-present-bounded**이며 화면 동등성은 미확인이다.

## 검증

- `node --test test/project-templates.test.js`: 저장·재사용·삭제·취소·명령 경로, 애플리케이션 저장소 경계와 복사 중 junction 교체 차단 8건 통과.
- `node --test --test-name-pattern "File New Projects Setup|Save Project as Template Cancel|New Project lists saved Templates|New Project uses the Home" test/desktop-workbench.test.js`: UI 진입·취소·재사용 4건 통과.
- `node --test test/desktop-workbench.test.js`: Workbench 전체 344건 통과.
- `node scripts/build.js`: 통과.
