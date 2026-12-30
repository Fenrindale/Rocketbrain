# Desktop 0.538.0 · SQL 파일과 폴더의 방언

Database 모드에서 **Settings → Database → SQL Dialects**를 연다. 데이터 소스가 없는 프로젝트 SQL 파일은 다음 순서로 방언을 찾는다.

1. 파일에 직접 지정한 방언
2. 가장 가까운 상위 폴더에 지정한 방언
3. **Project SQL Dialect**
4. **Global SQL Dialect**

예를 들어 Global이 MySQL, Project가 H2, `queries`가 SQLite, `queries/two.sql`이 PostgreSQL이면 `queries/one.sql`은 SQLite, `queries/two.sql`은 PostgreSQL, 프로젝트 루트의 `top.sql`은 H2다. Project를 `<None>`으로 되돌리면 `top.sql`은 MySQL을 상속한다. `Generic SQL`을 고르면 해당 범위에서 그 선택이 우선한다. 어떤 방언도 지정하지 않은 파일에는 기본적으로 방언을 선택하라는 배너가 보인다.

## 경로 지정

- **Add** 또는 표에서 `Alt+Insert`를 누른다. **Select Path**에 프로젝트 기준 경로를 입력하거나 **File…**, **Folder…**로 고른다. 새 행은 상위 범위의 방언으로 시작한다. 상속할 값이 없으면 Generic SQL로 시작한다.
- 왼쪽 경로를 선택하면 **Edit**로 경로를 바꾸거나 **Remove**와 `Alt+Delete`로 행을 없앨 수 있다. 오른쪽 방언 칸을 클릭하면 35개 항목이 열린다. Global과 Project에는 `<None>`도 있다.
- 하위 경로에 매핑이 있는 폴더의 방언을 바꾸면 확인 창이 열린다. **Override**는 하위 매핑을 지워 새 값을 상속시킨다. **Do Not Override**는 하위 매핑을 남긴다. **Cancel**은 폴더 변경을 취소한다.
- **Apply**는 설정 창을 열어 둔 채 저장한다. **OK**는 저장하고 닫는다. **Cancel**은 마지막 저장 이후의 편집을 버린다. 배너의 **Change dialect to…**와 파일 도구 모음의 **SQL Dialects…**에서도 경로와 기본값을 바꿀 수 있다. 현재 파일의 상속값을 보여 주려고 임시로 추가한 행은 그대로 두면 저장하지 않는다.

## 저장과 제한

Global은 사용자 설정 `rocketbrain.sql.globalDialect`에 방언 ID로 저장한다. Project는 `.idea/sqldialects.xml`의 `PROJECT`, 파일과 폴더는 프로젝트 기준 경로로 저장한다. 마지막 매핑을 지우면 다른 구성 요소가 없는 경우에만 해당 XML을 삭제한다. 열린 파일의 방언 이름과 배너를 갱신하며 연결된 데이터 소스를 바꾸거나 쿼리를 실행하지 않는다. 엔진마다 지원하는 분석과 완성 범위는 다르다.

이 설정의 편집은 신뢰한 단일 로컬 프로젝트에서 제공한다. 여러 루트에서는 기존 파일별 선택만 제공한다. 프로젝트 폴더 자체는 정션이나 짧은 경로로 열어도 되지만, 그 안에서 심볼릭 링크나 연결 지점을 거치는 경로, 설정 전용 폴더, 미저장 XML, 중복 경로, 알 수 없는 방언과 지원하지 않는 XML 형식은 거절한다. 경로는 최대 2,000개, 각 4,096자·64단계, XML은 1 MiB까지다. 저장 중 원본이나 선택 대상이 바뀌면 적용을 중단한다. 전역 설정과 프로젝트 파일은 별도로 저장하므로 오류가 나면 두 값을 확인한다.

## 원본 대조

격리한 DataGrip 2026.3에서 Global과 Project의 상속, 이미 매핑된 폴더의 상속, 경로 추가와 교체, 재귀 변경의 세 가지 선택, 취소와 재시작 후 복원을 확인했다. 원본 Windows 선택 창에서 폴더 경로를 입력하면 그 폴더로 이동했다. 폴더 자체를 새 매핑으로 고르는 원본 절차는 확인하지 못해 Rocketbrain에서는 파일과 폴더 선택을 구분했다.

## 설치본 확인

이 버전은 0.542.0과 함께 묶어 공개한다. [Windows x64 빌드 52720428049](https://github.com/Fenrindale/Rocketbrain/actions/runs/52720428049)의 격리 설치본에서 **33건**을 확인했다. Global과 Project 기본값, 폴더와 파일의 상속, 추가·교체·삭제, 폴더를 바꿀 때의 세 가지 선택, 배너와 도구 모음의 반영, 밖에서 바뀐 XML의 저장 거절을 검사했다.
