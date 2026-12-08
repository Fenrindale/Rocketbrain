# Desktop 0.158.0 매개변수 확인·실행 계획 후보

2026-12-08. DataGrip 2026.3의 실제 SQL 콘솔에서 매개변수 확인과 실행, Explain Analyse, Settings의 중첩 Escape, Playground와 콘솔 스키마 선택기를 추가 관찰했다. 원본 화면·입력은 [관찰 기록](desktop-01580-observation-20261208.md)에 적었고, 정확한 창 확인과 Craft Anything CLI의 clean-room 읽기로 수집했다. 비공개 캡처는 Git에서 제외한 `research/captures/paired/original-maria-01580/`에 있다.

## 이번 원본 관찰에서 확정한 흐름

| 진입점 | 확인한 결과 |
| --- | --- |
| View Parameters → OK → Ctrl+Enter | 440×134 별도 Parameters 창에서 `42`를 입력해 OK를 누르면 값이 보관되고 SQL은 실행되지 않았다. Ctrl+Enter는 보관된 값과 **Execute·Close** 버튼이 있는 창을 다시 열었다. Execute를 눌러 하단 한 행 `42`와 편집기 옆 `647 ms`를 확인했다. 반복 Ctrl+Enter에서도 값 `42`가 남았다. |
| Explain → Explain Analyse | 안전한 `SELECT 1;`에 대해 추가 확인 창 없이 하단 Database Output의 Query Plan 탭이 열렸고 `28 ms`가 표시됐다. 계획 연산자 표와 속성 영역이 보였다. |
| Settings의 정책 선택지 → Escape | 첫 Escape 뒤 선택지와 설정 창이 모두 남았고, 두 번째에서 선택지만, 세 번째에서 설정 창이 닫혔다. 설정은 바꾸거나 저장하지 않았다. |
| Playground | `File Resolve Mode`의 `Script`를 고르면 도구줄 표시와 체크가 바뀌었고, `Playground`로 되돌릴 수 있었다. SQL 분석 결과의 차이는 관찰하지 않았다. |
| 콘솔 스키마 선택기 | `information_schema`를 선택하면 도구줄 표시가 바뀌고 현재 스키마가 introspection 대상이 아니라는 경고가 나타났다. `SELECT DATABASE();` 한 행이 `information_schema`였고, 원래 `rocketbrain_fixture`로 되돌리자 경고가 사라졌다. |

## Rocketbrain 0.158.0 소스 범위

관리형 콘솔의 View Parameters는 값 확인을 **OK** 단계로, Ctrl+Enter의 실행을 **Execute·Close** 재검토 단계로 나눴다. 확인한 값은 같은 문서·프로필·연결 조건에서만 다시 보여주며 만료와 변경 상태를 검사한다. 이 구현은 0.157.0 설치본에서 OK 뒤 Ctrl+Enter가 바로 실행되던 흐름을 수정한다.

관리형 콘솔의 Explain 메뉴에서는 **Explain Analyse**를 선택할 수 있다. 선택한 읽기 쿼리를 해당 프로필의 측정 경로에 묶고, 원본에서 보인 하단 **Database Output > Query Plan**에 결과를 올리도록 했다. 관리형 Analyse는 별도 오른쪽 Webview를 열지 않으며 추가 승인 팝업 없이 진행한다. 원본의 `28 ms`는 원본 한 번의 측정값이지 Rocketbrain의 목표 시간이나 성능 판정 기준이 아니다.

Playground의 Script↔Playground 전환과 오른쪽 콘솔 스키마 선택기는 이번 소스 범위에 포함되지 않았다. Settings 중첩 Escape도 0.157.0 최종 설치본과 원본의 중간 포커스·팝업 상태가 달랐으며, 이 후보에서 동일 동작으로 수락하지 않는다.

## 첫 QA 설치본에서 발견한 콘솔 오류

첫 0.158.0 QA 설치본에서 Workspace Trust를 승인하고 저장된 MariaDB 데이터 소스를 연 뒤, 일반 SQL 콘솔을 먼저 열고 전용 관리형 콘솔을 열자 `profileSessionList`가 연결된 편집기의 URI를 읽는 과정에서 `Cannot read properties of undefined (reading 'toString')` 오류가 났다. 일반 콘솔의 공유 세션 바인딩에 URI가 없는 상태로 목록을 만드는 것이 원인이었다. 소스에서 일반 콘솔 바인딩의 URI를 보존하고 기존 URI 키로 생성된 바인딩도 복원하도록 수정했다. 같은 순서의 소유 MySQL·MariaDB 실서버 회귀 시험 **2/2**가 통과했다. 첫 QA 설치 파일은 이 수정이 없으므로 대체했다.

## 수정 격리 설치본에서 직접 확인한 결과

수정한 0.158.0 설치 파일 SHA-256은 `d0a54f4912ab60ff5520074324171d8d61488876bdc3b1dd7db50037f207c128`이고, 내장 확장 0.305.18 VSIX SHA-256은 `98a980126496d76548a5a9bd5220c6d4d56ff66bd41158557f87be363e100490`다. VSIX 41개 파일의 압축 무결성과 내용 검사가 통과했다. `D:\Rocketbrain-CodeOSS\qa-install-01580-fix-20261208`에 별도 설치한 Workbench SHA-256 `00b12129538f597d3a6105d628d3ffe7111c01c6f09c91fd95e285205489cb9d`와 내장 확장 매니페스트 SHA-256 `3e790dc2fb4ad1cb87c6dd84f341b02e4fbad17df608014e3291bb72efeb5b80`가 패키지 기록과 일치했다.

수정 설치본에서 일반 SQL 콘솔을 먼저 연 다음 전용 관리형 콘솔을 열었고 앞서 기록한 URI 오류는 나타나지 않았다. 소유 MariaDB의 `SELECT :rb_probe_param;` 초안에서는 View Parameters의 **OK**로 값 `42`를 확인한 다음 실제 Ctrl+Enter가 저장된 `42`와 **Execute·Close**를 표시했다. Close는 실행 없이 창을 닫았고, 다시 실행 검토를 연 뒤 Execute를 눌렀을 때 결과의 UIA DataItem 값이 `42`였다. 캡처는 Git에서 제외한 `research/captures/paired/rocketbrain-maria-01580/fix-dedicated-console/`, `fix-view-params/`, `fix-ctrl-enter-review/`, `fix-params-close/`, `fix-execute-result/`에 있다.

같은 설치본에서 안전한 `SELECT 1;`의 **Explain Analyse**를 실제 메뉴에서 선택하자 오른쪽 별도 Webview 없이 하단 **Database Output > Query Plan**만 열렸다. `fix-explain-analyse/after.png`에 있다. 원본의 계획 표는 `Operation`·`Params`·`Rows`·`Actual Rows`·`Raw Desc`와 속성 영역을 보여줬지만, 이 설치본은 `Query block`·`Table access` 중심의 다른 구성이다. 원본의 `28 ms`와 설치본의 실행 시간은 동등성 판정으로 비교하지 않았다.

## 남은 검증 범위

선택한 매개변수·실행 계획 경로는 설치본에서 눌러 확인했지만, Parameters는 여전히 원본의 별도 440×134 Swing 창과 다른 Workbench 내부 오버레이다. Explain Analyse의 하단 결과 구성과 Settings 중첩 Escape의 중간 포커스 상태도 다르다. Playground와 오른쪽 콘솔 스키마 선택기는 아직 없다. 같은 조건의 원본·설치본 P0 화면 수락은 **0/322**이고, 216행 집계는 **구현 178·부분 21·미구현 6·호스트 제공 11**로 유지한다.
