# @ilokesto/store

불변 상태와 selector 구독을 위한 작고 프레임워크 독립적인 TypeScript 스토어입니다.

[![npm](https://img.shields.io/npm/v/@ilokesto/store?style=flat&color=555)](https://www.npmjs.com/package/@ilokesto/store)
![MIT](https://img.shields.io/badge/license-MIT-555?style=flat)

[English](./README.md)

- `new Store<T>(initialState)`로 타입이 있는 스토어를 만듭니다.
- 명시적인 해제와 동등성 비교로 전체 상태나 선택한 값만 구독합니다.
- 프레임워크 런타임 의존성 없이 쓰기 작업에 미들웨어를 조합합니다.

## 설치

기여자는 [JSDOC.md](./JSDOC.md)의 영어 API 문서 계약을 따르고 `pnpm lint:jsdoc`를 실행하세요. `pnpm test:tooling`에도 포함되며 배포 선언에 주석이 보존되어 편집기에서 확인할 수 있습니다.

```sh
pnpm add @ilokesto/store
```

`npm install @ilokesto/store`도 사용할 수 있습니다. ESM과 TypeScript 선언을 제공합니다.

하나의 패키지에서 두 개의 공개 진입점을 제공합니다.

- `@ilokesto/store`: `Store` 및 코어 타입.
- `@ilokesto/store/utils`: 스토어 조합 유틸리티 및 해당 타입.

### v2에서 v3로 마이그레이션

`createStore(initialState)`를 `new Store(initialState)`로 변경하고,
기존 루트에서 가져오던 유틸리티를 `/utils` 경로에서 가져오도록 변경하세요.
스토어와 쓰기 가능한 파생 뷰에서 `setState(value)`는 `set(value)`로,
`setState(updater)`는 `update(updater)`로 변경하세요. `set()`에 전달한 함수는
값 자체로 저장되고 `update()`에 전달한 함수는 다음 상태를 계산합니다.
`replaceState(value, source?)`는 `set(value, { bypassMiddleware: true, source })`로
변경하세요. 출처가 없으면 `source`를 생략합니다. 미들웨어 우회는 구조적
`WritableStore`가 아니라 `Store`의 명시적 기능입니다.
`focus(source, read)`는 `derived(source, read)`로,
`focus(source, read, write, options?)`는 `derived(source, read, write, options?)`로 변경하세요.
스토어 기능 타입은 서로 독립적입니다. 기존 `StoreApi`에서 세 기능이 모두 필요하면
`ReadableStore<T> & WritableStore<T> & SubscribableStore<T>`로 변경하세요.
미들웨어 등록은 `Store`의 책임입니다. 기존 `WritableFocus`,
`WritableDerivedStore`, `DisposableWritableStore`는 여기에 `DisposableStore`를
조합하고, `DisposableReadableStore`는 읽기·구독·해제 교차 타입으로 변경하세요.
`trackedDerived(source, read, options?)`는
`derived(source, read, { ...options, tracking: "shallow" })`로 변경하세요.
`TrackedDerivedOptions` 타입은 `DerivedOptions`로 변경됩니다.
`pushMiddleware(fn)`과 `unshiftMiddleware(fn)`는 각각
`addMiddleware(fn, { position: "append" })`와
`addMiddleware(fn, { position: "prepend" })`로 변경하세요.
반환된 함수를 호출하면 이후 쓰기에서 해당 등록을 제거합니다.
`memoizeSelector`, `MemoizedSelector`, `MemoizeSelectorOptions`는 공개하지 않습니다.
스토어 파생 계산에서는 selector를 `derived(source, read, { cacheSize })`에 직접 전달하고
뷰를 `dispose()`하여 캐시를 해제하세요. `cacheSize`는 참조 기반 입력 캐시 크기를,
`equalityFn`은 입력이 아닌 출력 비교를 설정합니다. 사용자 정의 입력 동등성 비교가 있는
독립적인 selector 메모이제이션은 더 이상 제공하지 않습니다.
`subscribeSelector(selector, listener, equalityFn?)`는
`subscribe(selector, listener, { equalityFn })`로 변경하세요. 기본 `Object.is`를
사용할 때는 옵션을 생략합니다. `subscribe(listener)`와 `subscribeCommit(listener)`의
동작은 유지되며 `subscribe`를 오버라이드한 서브클래스는 두 오버로드를 구현해야 합니다.
`Store` 생성자와 상태 관리 동작은 유지됩니다. 추가 패키지 설치는 필요하지 않습니다.

```ts
import { Store } from '@ilokesto/store';
import { derived } from '@ilokesto/store/utils';

const counter = new Store({ count: 0 });
const count = derived(
  counter,
  state => state.count,
  (state, value) => ({ ...state, count: value }),
);
const doubled = derived(count, value => value * 2);

Store.batch(() => {
  count.set(1);
  count.update(value => value + 1);
});

counter.getState(); // { count: 2 }
doubled.getState(); // 4

doubled.dispose();
count.dispose();
```

## 빠른 시작

카운터를 만들고 count 변화를 구독한 뒤 구독을 해제합니다.

```ts
import { Store } from '@ilokesto/store';

type CounterState = {
  count: number;
};

const counter = new Store<CounterState>({ count: 0 });

const unsubscribe = counter.subscribe(
  state => state.count,
  (next, previous) => {
    console.log(`${previous} -> ${next}`);
  },
);

counter.set({ count: 1 });
counter.update(previous => ({ count: previous.count + 1 }));

console.log(counter.getInitialState()); // { count: 0 }
console.log(counter.getState()); // { count: 2 }

unsubscribe();
```

스냅샷은 불변 값으로 다루고 객체나 배열을 변경할 때 새 참조를 반환하세요.
상태가 `Object.is`로 같으면 알림을 생략하며 selector의 기본 동등성 비교도 `Object.is`입니다.
등록할 때 selector는 실행하지만 listener를 즉시 호출하지는 않습니다.
인자 없는 변경 알림에는 `subscribe(listener)`, 선택값 구독에는
`subscribe(selector, listener, options?)`를 사용하세요.
`options.equalityFn`은 이전 선택값과 다음 선택값을 비교합니다.

프레임워크 hook, 영속화 헬퍼와 DevTools 연동은 상위 계층의 역할입니다.

함수 자체를 포함한 값 교체에는 `set(value)`, 계산에는 `update(updater)`를 사용하세요.
함수가 아닌 교체 값과 updater는 미들웨어에 그대로 전달합니다.
함수 값은 실행하지 않고 저장할 수 있도록 감싸서 전달합니다.
`Snapshot<T>`는 읽기, selector와 파생 view에서 함수 호출 시그니처를 보존합니다.
객체와 배열 스냅샷에는 기존의 얕은 readonly 타입을 유지합니다.

알림은 캡처한 커밋을 동기 FIFO 순서로 전달합니다. Listener 오류는 전달을 마친 뒤
`AggregateError`로 모아 던지며 이미 커밋한 상태를 되돌리지 않습니다.
재진입 쓰기는 즉시 커밋되며 해당 알림의 전달만 현재 알림 전달이 끝날 때까지 대기합니다.
구독 해제는 즉시 적용됩니다.

미들웨어를 등록할 때 위치를 명시하고, 더 이상 필요하지 않으면 해제하세요.

```ts
import { Store } from '@ilokesto/store';

const store = new Store(0);
const remove = store.addMiddleware(
  (action, next) => next(typeof action === 'number' ? action * 2 : action),
  { position: 'append' },
);
store.set(3);
store.getState(); // 6
remove();
store.set(3);
store.getState(); // 3
```

`prepend`는 기존 미들웨어보다 앞에, `append`는 뒤에 추가합니다.
등록마다 독립적인 해제 함수를 반환하며 반복 호출해도 안전합니다.
미들웨어를 제거해도 이전 쓰기에서 이미 캡처한 continuation은 변경되지 않습니다.
제거 후 해제 함수 자체를 보관하더라도 해당 등록이나 파이프라인을 계속 참조하지 않습니다.
구독 해제 함수도 구독 해제 또는 소유 뷰의 `dispose()` 이후 등록 참조를 정리합니다.

## 스토어 조합

| API | 진입점 | 용도 |
| --- | --- | --- |
| `Store.batch()` | `@ilokesto/store` | 동기 쓰기의 일반 알림을 합칩니다. 커밋 관찰자는 개별 커밋을 받습니다. |
| `derived` | `@ilokesto/store/utils` | 하나 이상의 스토어에서 지연 계산되는 읽기 전용 뷰를 만들며, 단일 쓰기 가능한 원본에 불변 방식으로 값을 반영할 수도 있습니다. |
| `withLifecycle` | `@ilokesto/store/utils` | 첫 구독에 리소스를 획득하고 마지막 구독 해제에 정리합니다. |
| `StoreFamily` | `@ilokesto/store/utils` | 키별 스토어 패밀리를 생성하고 명시적으로 제거·정리합니다. |

`new StoreFamily(factory, options?)`로 생성합니다. 생성 함수는 요청한 키를
전달받으며, 해당 키에 캐시된 인스턴스가 없을 때만 실행됩니다.

```ts
import { Store } from '@ilokesto/store';
import { StoreFamily } from '@ilokesto/store/utils';

const counters = new StoreFamily((id: string) => new Store({ id, count: 0 }));
const first = counters.get('apple');
counters.get('apple') === first; // true
counters.remove('apple');
counters.get('apple') === first; // false
counters.dispose();
```

마이그레이션: `createStoreFamily(factory, options)`를
`new StoreFamily(factory, options)`로 바꾸세요. 기존 생성 함수 export는
제거되므로 하위 호환되지 않는 API 변경입니다. `StoreFamily`는 기존 구조적
인터페이스를 대신해 생성자와 인스턴스 타입을 함께 제공합니다.
키 비교, 콜백과 정리 동작은 유지합니다. 항목을 제거하면 Family의 참조를
해제하고 인스턴스에 `dispose()`가 있으면 호출합니다. 외부에서 참조하는
일반 `Store`는 계속 사용할 수 있습니다.

소유한 뷰와 스토어 패밀리가 더 이상 필요하지 않으면 `dispose()`를 호출하세요.
코어 진입점의 `ReadableStore<T>`, `WritableStore<T>`, `SubscribableStore<T>`와
`/utils`의 `DisposableStore`를 필요한 기능에 따라 조합하세요.
`derived`는 스냅샷 읽기와 일반 `subscribe`만 (쓰기 반영 시에는 `update`도)
원본에 요구하며 선택값 구독 오버로드는 필요하지 않습니다.
`withLifecycle`은 읽기와 두 구독 오버로드를 요구하며 두 함수 모두 해제 가능한 뷰를 반환합니다.

```ts
import { Store } from '@ilokesto/store';
import type { ReadableStore, WritableStore, SubscribableStore } from '@ilokesto/store';
import { derived } from '@ilokesto/store/utils';
import type { DisposableStore } from '@ilokesto/store/utils';

const store = new Store({ count: 0 });
const count: ReadableStore<number> & WritableStore<number> &
  SubscribableStore<number> & DisposableStore = derived(
    store, state => state.count, (state, count) => ({ ...state, count }),
  );
const writer: WritableStore<number> = count;
writer.set(2);
count.getState(); // 2
count.dispose();
```

`derived`의 기본값은 `tracking: "identity"`이며 `cacheSize`를 설정할 수 있습니다.
단일 읽기 전용 뷰에 `tracking: "shallow"`를 사용하면 일반 객체나 배열의
최상위 속성 읽기를 추적하고 중첩 값은 참조로 비교합니다.
임시 Proxy를 사용하므로 계산에서 입력 객체 자체의 참조를 비교하거나
Proxy를 계산 외부로 노출하지 마세요. 일반 객체나 배열이 아닌 입력은
참조 기반으로 처리합니다. Shallow 추적은 `cacheSize`, 원본 튜플,
쓰기 함수와 함께 사용할 수 없습니다.

```ts
import { Store } from '@ilokesto/store';
import { derived } from '@ilokesto/store/utils';

const store = new Store({ count: 1, label: 'items' });
const count = derived(store, state => ({ count: state.count }), { tracking: 'shallow' });
const first = count.getState();
store.update(state => ({ ...state, label: 'products' }));
count.getState() === first; // true
count.dispose();
```

`Store.subscribeCommit`은 개별 커밋을 관찰합니다. `Store.set(value)`는 기본적으로
미들웨어를 거치며 `Store.set(value, { bypassMiddleware: true, source })`는 미들웨어를
우회해 값을 즉시 커밋하고 선택적 출처를 해당 커밋에만 기록합니다.
출처를 지정하려면 우회를 명시해야 합니다.

<details>
<summary>개발</summary>

Node 24.22.1과 pnpm 12.25.1을 사용하고 저장소 루트에서 실행하세요.

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
```

`pnpm test`는 한 번 빌드한 뒤 `test:unit`, `test:types`, `test:tooling`을 실행합니다. 테스트는 `tests/unit`, `tests/types`, `tests/tooling`에 모여 있으며 빌드 결과는 `dist/`에 생성됩니다.

`src/shared`는 내부 스케줄러, 해제 핸들, 공통 구조적 타입을 담당합니다.
`src/core`는 상태, 구독, 미들웨어, 공개 배치 함수를 담당합니다.
`src/utils`는 코어 계약을 조합합니다. shared는 코어와 유틸리티에 의존하지 않으며
코어는 유틸리티에 의존하지 않습니다.
루트 진입점은 코어만, `src/utils/index.ts`는 유틸리티만 공개합니다.
외부에 필요한 shared 타입은 코어에서 재export하며 shared 자체와 다른 내부 구현 경로는
공개 패키지 하위 경로가 아닙니다.

마이그레이션 이력을 보존하세요.
PR에서는 Verify를 실행하고 main 변경 시 Changesets 릴리스 PR을 생성·갱신합니다.
릴리스 PR을 머지하면 해당 main 커밋의 Verify 성공 후 검증된 패키지를 npm에 게시합니다.
적용 전에 Actions의 PR 생성 권한과 Production 환경의 `NPM_TOKEN`을 설정하세요.
로컬 게시는 하지 않습니다.

</details>
