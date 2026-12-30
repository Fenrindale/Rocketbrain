# 0.551.0 Editor Tabs

**Settings ▸ Editor ▸ General ▸ Editor Tabs**에서 값이 고정돼 있던 일곱 줄이 동작한다. 기본값과 표시는 IntelliJ IDEA와 DataGrip 2026.3에서 확인했다. Apply를 누르면 열려 있는 탭도 바로 바뀐다.

## 파일 탭

| 설정 | 처음 값 | 하는 일 |
|---|---|---|
| Show file extension | 켬 | 끄면 마지막 확장자를 뺀다. `archive.tar.txt`는 `archive.tar`가 되고 `.env`, `Makefile`은 그대로다. |
| Show directory for non-unique file names | 켬 | 이름이 같은 파일이 열려 있으면 폴더를 앞에 붙인다. `shop\Order.java`, `store\Order.java`처럼 구분되는 만큼만 쓴다. |
| Mark modified | 끔 | 저장하지 않은 파일의 탭에 닫기 단추 자리에 파란 점을 보인다. |
| Show full path on mouse hover | 켬 | 끄면 탭에 툴팁이 없다. |
| Sort tabs alphabetically | 끔 | 켜면 열린 탭을 바로 정렬하고, 새로 여는 파일도 제자리에 넣는다. |

- 이름은 대소문자까지 같아야 같은 이름으로 본다.
- 정렬은 탭에 보이는 글을 기준으로 하며 대소문자는 가리지 않는다. 끄면 탭은 그 순서에 남는다.

## 데이터베이스 객체 탭 (DataGrip 모드)

| 설정 | 처음 값 | 하는 일 |
|---|---|---|
| Always show qualified names for database objects in tab titles | 끔 | `stock` 대신 `inventory.stock`으로 쓴다. |
| Shorten datasource and object names in tab titles | 켬 | 긴 이름의 가운데를 `…`로 줄인다. |

- 이름만 쓸 때는 20자, 스키마와 함께 쓸 때는 전체 36자, 데이터 소스 이름은 25자를 넘으면 줄인다. 줄인 표 탭에 마우스를 올리면 전체 이름이 나온다.
- 한 데이터 소스의 서로 다른 스키마에서 이름이 같은 객체를 함께 열면, 설정과 관계없이 스키마를 붙인다.
- 데이터 소스가 하나면 표와 정의의 탭에 소스 이름을 쓰지 않는다. 둘 이상이면 `stock [Books]`처럼 뒤에 붙인다.

## 원본과 다르거나 확인하지 못한 것

- 다음은 원본 동작을 확인하지 못해 이렇게 정했다.
  - 고정한 탭은 앞에 두고 그 안에서만 정렬한다.
  - **Open new tabs at the end**를 함께 켜면 정렬이 우선한다.
  - 정렬된 탭을 끌어 옮기면, 다음에 파일을 열거나 닫을 때까지 그 자리에 둔다.
  - 스키마 이름이 18자를 넘으면 객체 이름과 같은 방식으로 줄인다.
  - 프로젝트 맨 위에 있는 파일은 같은 이름의 파일이 열려 있어도 폴더를 붙이지 않는다.
- 데이터 소스 이름은 30자가 25자로 줄어드는 것만 확인했다. 몇 자부터 줄이는지는 확인하지 못했다.
- 데이터베이스 객체 탭의 두 설정은 MySQL에서만 원본과 대조했다.

## 설치본 확인

이 버전은 0.552.0과 함께 묶어 공개한다. [Windows x64 빌드 52786924832](https://github.com/Fenrindale/Rocketbrain/actions/runs/52786924832)의 격리 설치본에서 IntelliJ IDEA 모드 22건, 일회용 MySQL 8.4.13과 DataGrip 모드 17건, 모두 **39건**을 확인했다. 이름이 같은 파일의 폴더, 저장하지 않은 파일의 점, 알파벳 순서, 긴 이름의 줄임과 전체 이름, 스키마와 데이터 소스 이름을 검사했다.
