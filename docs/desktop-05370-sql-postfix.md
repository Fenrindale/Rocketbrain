# Desktop 0.537.0 · SQLite 콘솔의 SQL 후위 완성

SQLite 콘솔에서 `select crate.from`을 입력한 뒤 **Tab**을 누르면 `crate`가 다음 줄의 `from` 뒤로 이동한다. 커서는 `select` 뒤에 남아 열을 바로 입력할 수 있다. 일부만 입력했다면 `select crate.fr`에서 **Ctrl+Space**를 누르고 목록의 **from**을 **Enter**로 선택한다.

| 키 | 입력 예 | 결과 |
| --- | --- | --- |
| `from` | `select crate.from` | 열을 입력할 자리를 남기고 `from crate`를 붙인다. |
| `cfrom` | `select crate.cfrom` | 표나 뷰의 열을 순서대로 나열하고 `from crate`를 붙인다. |
| `afrom` | `select stock_item.afrom` | `crate_id as ci`처럼 각 열에 별칭을 붙인다. 중복되는 별칭에는 번호가 붙는다. |
| `join` | `select crate.join` | `select *`와 두 표의 조인 조건을 만든다. 후보가 여러 개면 목록에서 고른다. 후보가 없으면 표와 조건을 입력할 자리를 남긴다. |
| `cast` | `select id + 3.cast` | `select cast(id + 3 as )`의 형식 이름 자리에 커서를 둔다. |

Database 모드의 **Settings → Editor → General → Postfix Completion**에서 **Enable postfix completion**이나 **SQL** 아래의 각 항목을 바꾼다. 다섯 항목 모두 기본으로 켜져 있다. SQL 그룹 전체를 클릭하거나 선택한 행에서 **Space**를 누를 수도 있다. 설정은 **Apply** 또는 **OK**로 저장한다. Java의 후위 완성 설정은 별도로 유지한다.

## 적용 범위

`from` 계열과 `join`은 현재 구조나 마지막으로 읽은 구조에서 찾은 표·뷰 이름 하나가 `select` 뒤에 있을 때 사용한다. `main.crate`처럼 스키마를 붙이거나 공백이 있는 이름을 큰따옴표로 감쌀 수 있다. `cast`는 SELECT 항목, 함수 인수, WHERE 조건, UPDATE 대입값의 한 줄짜리 식에 적용한다. 변환은 SQL을 실행하지 않는다.

대문자 키, 주석이나 문자열 내부, `crate.from`처럼 `select`가 없는 입력에는 적용하지 않는다. 기존 열이나 주석을 지우거나 `from`을 중복해서 만들 수 있는 경우에도 자동 치환을 건너뛴다. 원문은 256 KiB, 대상 문장은 4,096토큰, 생성할 텍스트는 65,536자까지 처리한다. 열 목록이 불완전하면 전체 열이나 조인 조건을 만들지 않는다.

조인은 객체가 2,000개 이하인 스키마에서 최대 32개 후보를 표시한다. SQLite는 구조를 읽을 때 외래 키 정보를 최대 512 KiB까지 함께 가져온다. 후보는 읽은 외래 키와 기존 SQL 완성 설정에 따른 동명 열에서 찾는다. 큰 표가 많을 때는 열 비교 횟수를 제한해 일부 후보가 빠질 수 있다. 동명 열의 의미와 실제 관계는 실행 전에 확인한다.

## 검증

격리한 DataGrip 2026.3에서 SQLite 표 세 개와 뷰 한 개로 직접 Tab, Ctrl+Space와 Enter, 조인 후보와 커서 위치, 따옴표가 있는 이름, 대소문자, 미지원 문맥을 확인했다. 여러 열이나 주석을 없애는 원본의 일부 치환은 원문 보존을 위해 제한했다.

## 설치본 확인

이 버전은 0.542.0과 함께 묶어 공개한다. [Windows x64 빌드 52720428049](https://github.com/Fenrindale/Rocketbrain/actions/runs/52720428049)의 격리 설치본에서 **37건**을 확인했다. 다섯 가지 키의 목록과 **Tab** 치환, 외래 키와 이름이 같은 열을 쓰는 조인 후보, 한 번의 `Ctrl+Z`, 적용하지 않는 입력, 설정 창의 **Cancel**·**Apply**·**OK**를 검사했다. 남은 후보가 하나면 `Ctrl+Space`가 목록 없이 바로 치환한다.
