# 0.543.0 표의 글꼴, 숫자·날짜 형식, 자동 전치

**Settings > Database > Data Editor and Viewer**에서 값만 보여 주던 항목들이 실제로 저장되고 표에 적용된다. DataGrip 2026.3에서 같은 표를 열어 확인한 동작을 따른다.

## Data Presentation

- **Use custom font:** 과 글꼴·**Size**·**Line height**, **Alternate row colors**, **Show boolean values as**를 이 페이지에서 바꾼다. 글꼴 목록의 첫 글꼴은 편집기 글꼴이다.
- **Automatically transpose tables**는 `Never`, `If a table has one record`, `Always` 중 하나다. 다음에 여는 테이블과 뷰부터 적용한다. 이미 열린 표는 그대로 두고, 쿼리 결과는 전치하지 않는다.

## Custom Number Formats

- **Decimal separator**와 **Grouping separator:** 는 정수와 소수에 모두 적용한다. 문자열 열은 바꾸지 않는다.
- **Number pattern**은 묶음 크기, 묶음 사용 여부, 숫자 앞뒤의 글자를 정한다. **소수점 아래 자릿수는 패턴과 관계없이 값 그대로다.** `0.000`을 넣어도 `1234.5`는 `1234.5`다.
- 패턴은 이 페이지의 두 구분 기호로 쓴다. 소수점이 `,`이고 묶음이 `.`이면 `#.##0,00`이다.
- 읽을 수 없는 숫자 패턴은 저장되지만 적용되지 않고, 숫자를 원래 모양으로 보여 준다.
- **Infinity**와 **NaN**에 적은 글자로 두 값을 표시한다.

## Custom Date/Time Formats

- 날짜, 시간, 날짜와 시간, 시간대가 있는 두 종류에 각각 패턴을 정한다. MySQL의 `TIMESTAMP`는 **Datetime/timestamp**를 따른다.
- 읽을 수 없는 패턴을 켠 채로는 저장할 수 없다. 이때 페이지의 다른 변경도 저장하지 않는다.
- `0000-00-00`이나 100시간이 넘는 `TIME`처럼 패턴으로 나타낼 수 없는 값은 원래 모양으로 남는다.

각 패턴 뒤에는 그 패턴으로 표시한 예시나 잘못된 이유가 나온다. **Apply**나 **OK**를 누르면 열려 있는 표도 바로 바뀐다.

형식은 보이는 모양만 바꾼다. 셀을 편집할 때와 Text 보기에서는 데이터베이스가 준 값을 쓰고, 복사하거나 내보낼 때도 같다.

## 원본과 다르거나 확인하지 못한 점

- 원본에서는 Infinity·NaN, 시간대가 있는 날짜·시간, 복사할 때의 모양을 확인하지 못했다. 이 부분은 설정 이름과 `java.text` 패턴의 뜻에 맞춰 만들었다.
- 달과 요일 이름은 영어로 표시한다. 숫자 패턴의 지수(`0E0`)와 날짜 패턴의 주 단위 연도(`Y`)는 지원하지 않는다.
- **Display temporal data in time zone**과 이 페이지에서 아직 회색인 나머지 항목은 바꿀 수 없다.

## 설치본 확인

이 버전은 0.547.0과 함께 묶어 공개한다. [Windows x64 빌드 52752261277](https://github.com/Fenrindale/Rocketbrain/actions/runs/52752261277)의 격리 설치본과 일회용 MySQL 8.4.13, MariaDB 11.4.8에서 각각 14건, 모두 **28건**을 확인했다. 처음 값과 예시, 잘못된 패턴의 이유와 저장 거절, 열려 있는 표에 바로 적용되는 것, 편집할 때의 원래 값, 한 행짜리 표의 자동 전치를 검사했다.
