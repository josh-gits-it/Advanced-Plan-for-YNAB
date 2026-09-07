//#region \0rolldown/runtime.js
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJSMin = (cb, mod) => () => (mod || (cb((mod = { exports: {} }).exports, mod), cb = null), mod.exports);
var __exportAll = (all, no_symbols) => {
	let target = {};
	for (var name in all) __defProp(target, name, {
		get: all[name],
		enumerable: true
	});
	if (!no_symbols) __defProp(target, Symbol.toStringTag, { value: "Module" });
	return target;
};
var __copyProps = (to, from, except, desc) => {
	if (from && typeof from === "object" || typeof from === "function") for (var keys = __getOwnPropNames(from), i = 0, n = keys.length, key; i < n; i++) {
		key = keys[i];
		if (!__hasOwnProp.call(to, key) && key !== except) __defProp(to, key, {
			get: ((k) => from[k]).bind(null, key),
			enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable
		});
	}
	return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", {
	value: mod,
	enumerable: true
}) : target, mod));
//#endregion
//#region node_modules/svelte/src/internal/shared/utils.js
var is_array = Array.isArray;
var index_of = Array.prototype.indexOf;
var includes = Array.prototype.includes;
var array_from = Array.from;
var define_property = Object.defineProperty;
var get_descriptor = Object.getOwnPropertyDescriptor;
var get_descriptors = Object.getOwnPropertyDescriptors;
var object_prototype = Object.prototype;
var array_prototype = Array.prototype;
var get_prototype_of = Object.getPrototypeOf;
var is_extensible = Object.isExtensible;
/**
* @param {any} thing
* @returns {thing is Function}
*/
function is_function(thing) {
	return typeof thing === "function";
}
var noop = () => {};
/** @param {Array<() => void>} arr */
function run_all(arr) {
	for (var i = 0; i < arr.length; i++) arr[i]();
}
/**
* TODO replace with Promise.withResolvers once supported widely enough
* @template [T=void]
*/
function deferred() {
	/** @type {(value: T) => void} */
	var resolve;
	/** @type {(reason: any) => void} */
	var reject;
	return {
		promise: new Promise((res, rej) => {
			resolve = res;
			reject = rej;
		}),
		resolve,
		reject
	};
}
/**
* When encountering a situation like `let [a, b, c] = $derived(blah())`,
* we need to stash an intermediate value that `a`, `b`, and `c` derive
* from, in case it's an iterable
* @template T
* @param {ArrayLike<T> | Iterable<T>} value
* @param {number} [n]
* @returns {Array<T>}
*/
function to_array(value, n) {
	if (Array.isArray(value)) return value;
	if (n === void 0 || !(Symbol.iterator in value)) return Array.from(value);
	/** @type {T[]} */
	const array = [];
	for (const element of value) {
		array.push(element);
		if (array.length === n) break;
	}
	return array;
}
//#endregion
//#region node_modules/svelte/src/internal/client/constants.js
/**
* An effect that does not destroy its child effects when it reruns.
* Runs as part of render effects, i.e. not eagerly as part of tree traversal or effect flushing.
*/
var MANAGED_EFFECT = 1 << 24;
var CLEAN = 1024;
var DIRTY = 2048;
var MAYBE_DIRTY = 4096;
var INERT = 8192;
var DESTROYED = 16384;
/** Set once a reaction has run for the first time */
var REACTION_RAN = 32768;
/** Effect is in the process of getting destroyed. Can be observed in child teardown functions */
var DESTROYING = 1 << 25;
/**
* 'Transparent' effects do not create a transition boundary.
* This is on a block effect 99% of the time but may also be on a branch effect if its parent block effect was pruned
*/
var EFFECT_TRANSPARENT = 65536;
var HEAD_EFFECT = 1 << 18;
var EFFECT_PRESERVED = 1 << 19;
var USER_EFFECT = 1 << 20;
var EFFECT_OFFSCREEN = 1 << 25;
/**
* Tells that we marked this derived and its reactions as visited during the "mark as (maybe) dirty"-phase.
* Will be lifted during execution of the derived and during checking its dirty state (both are necessary
* because a derived might be checked but not executed). This is a pure performance optimization flag and
* should not be used for any other purpose!
*/
var WAS_MARKED = 65536;
var REACTION_IS_UPDATING = 1 << 21;
var ASYNC = 1 << 22;
var ERROR_VALUE = 1 << 23;
var STATE_SYMBOL = Symbol("$state");
var LEGACY_PROPS = Symbol("legacy props");
var LOADING_ATTR_SYMBOL = Symbol("");
var ATTRIBUTES_CACHE = Symbol("attributes");
var CLASS_CACHE = Symbol("class");
var STYLE_CACHE = Symbol("style");
var TEXT_CACHE = Symbol("text");
var FORM_RESET_HANDLER = Symbol("form reset");
/** allow users to ignore aborted signal errors if `reason.name === 'StaleReactionError` */
var STALE_REACTION = new class StaleReactionError extends Error {
	name = "StaleReactionError";
	message = "The reaction that called `getAbortSignal()` was re-run or destroyed";
}();
var IS_XHTML = !!globalThis.document?.contentType && /* @__PURE__ */ globalThis.document.contentType.includes("xml");
/**
* `%name%(...)` can only be used during component initialisation
* @param {string} name
* @returns {never}
*/
function lifecycle_outside_component(name) {
	throw new Error(`https://svelte.dev/e/lifecycle_outside_component`);
}
//#endregion
//#region node_modules/svelte/src/internal/client/errors.js
/**
* Cannot create a `$derived(...)` with an `await` expression outside of an effect tree
* @returns {never}
*/
function async_derived_orphan() {
	throw new Error(`https://svelte.dev/e/async_derived_orphan`);
}
/**
* Keyed each block has duplicate key `%value%` at indexes %a% and %b%
* @param {string} a
* @param {string} b
* @param {string | undefined | null} [value]
* @returns {never}
*/
function each_key_duplicate(a, b, value) {
	throw new Error(`https://svelte.dev/e/each_key_duplicate`);
}
/**
* `%rune%` cannot be used inside an effect cleanup function
* @param {string} rune
* @returns {never}
*/
function effect_in_teardown(rune) {
	throw new Error(`https://svelte.dev/e/effect_in_teardown`);
}
/**
* Effect cannot be created inside a `$derived` value that was not itself created inside an effect
* @returns {never}
*/
function effect_in_unowned_derived() {
	throw new Error(`https://svelte.dev/e/effect_in_unowned_derived`);
}
/**
* `%rune%` can only be used inside an effect (e.g. during component initialisation)
* @param {string} rune
* @returns {never}
*/
function effect_orphan(rune) {
	throw new Error(`https://svelte.dev/e/effect_orphan`);
}
/**
* Maximum update depth exceeded. This typically indicates that an effect reads and writes the same piece of state
* @returns {never}
*/
function effect_update_depth_exceeded() {
	throw new Error(`https://svelte.dev/e/effect_update_depth_exceeded`);
}
/**
* Cannot do `bind:%key%={undefined}` when `%key%` has a fallback value
* @param {string} key
* @returns {never}
*/
function props_invalid_value(key) {
	throw new Error(`https://svelte.dev/e/props_invalid_value`);
}
/**
* Property descriptors defined on `$state` objects must contain `value` and always be `enumerable`, `configurable` and `writable`.
* @returns {never}
*/
function state_descriptors_fixed() {
	throw new Error(`https://svelte.dev/e/state_descriptors_fixed`);
}
/**
* Cannot set prototype of `$state` object
* @returns {never}
*/
function state_prototype_fixed() {
	throw new Error(`https://svelte.dev/e/state_prototype_fixed`);
}
/**
* Updating state inside `$derived(...)`, `$inspect(...)` or a template expression is forbidden. If the value should not be reactive, declare it without `$state`
* @returns {never}
*/
function state_unsafe_mutation() {
	throw new Error(`https://svelte.dev/e/state_unsafe_mutation`);
}
/**
* A `<svelte:boundary>` `reset` function cannot be called while an error is still being handled
* @returns {never}
*/
function svelte_boundary_reset_onerror() {
	throw new Error(`https://svelte.dev/e/svelte_boundary_reset_onerror`);
}
//#endregion
//#region node_modules/svelte/src/constants.js
var HYDRATION_ERROR = {};
var UNINITIALIZED = Symbol("uninitialized");
var NAMESPACE_HTML = "http://www.w3.org/1999/xhtml";
var NAMESPACE_SVG = "http://www.w3.org/2000/svg";
var NAMESPACE_MATHML = "http://www.w3.org/1998/Math/MathML";
/**
* Reading a derived belonging to a now-destroyed effect may result in stale values
*/
function derived_inert() {
	console.warn(`https://svelte.dev/e/derived_inert`);
}
/**
* Hydration failed because the initial UI does not match what was rendered on the server. The error occurred near %location%
* @param {string | undefined | null} [location]
*/
function hydration_mismatch(location) {
	console.warn(`https://svelte.dev/e/hydration_mismatch`);
}
/**
* The `value` property of a `<select multiple>` element should be an array, but it received a non-array value. The selection will be kept as is.
*/
function select_multiple_invalid_value() {
	console.warn(`https://svelte.dev/e/select_multiple_invalid_value`);
}
/**
* A `<svelte:boundary>` `reset` function only resets the boundary the first time it is called
*/
function svelte_boundary_reset_noop() {
	console.warn(`https://svelte.dev/e/svelte_boundary_reset_noop`);
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/hydration.js
/** @import { TemplateNode } from '#client' */
/**
* Use this variable to guard everything related to hydration code so it can be treeshaken out
* if the user doesn't use the `hydrate` method and these code paths are therefore not needed.
*/
var hydrating = false;
/** @param {boolean} value */
function set_hydrating(value) {
	hydrating = value;
}
/**
* The node that is currently being hydrated. This starts out as the first node inside the opening
* <!--[--> comment, and updates each time a component calls `$.child(...)` or `$.sibling(...)`.
* When entering a block (e.g. `{#if ...}`), `hydrate_node` is the block opening comment; by the
* time we leave the block it is the closing comment, which serves as the block's anchor.
* @type {TemplateNode}
*/
var hydrate_node;
/** @param {TemplateNode | null} node */
function set_hydrate_node(node) {
	if (node === null) {
		hydration_mismatch();
		throw HYDRATION_ERROR;
	}
	return hydrate_node = node;
}
function hydrate_next() {
	return set_hydrate_node(/* @__PURE__ */ get_next_sibling(hydrate_node));
}
/** @param {TemplateNode} node */
function reset(node) {
	if (!hydrating) return;
	if (/* @__PURE__ */ get_next_sibling(hydrate_node) !== null) {
		hydration_mismatch();
		throw HYDRATION_ERROR;
	}
	hydrate_node = node;
}
function next(count = 1) {
	if (hydrating) {
		var i = count;
		var node = hydrate_node;
		while (i--) node = /* @__PURE__ */ get_next_sibling(node);
		hydrate_node = node;
	}
}
/**
* Skips or removes (depending on {@link remove}) all nodes starting at `hydrate_node` up until the next hydration end comment
* @param {boolean} remove
*/
function skip_nodes(remove = true) {
	var depth = 0;
	var node = hydrate_node;
	while (true) {
		if (node.nodeType === 8) {
			var data = node.data;
			if (data === "]") {
				if (depth === 0) return node;
				depth -= 1;
			} else if (data === "[" || data === "[!" || data[0] === "[" && !isNaN(Number(data.slice(1)))) depth += 1;
		}
		var next = /* @__PURE__ */ get_next_sibling(node);
		if (remove) node.remove();
		node = next;
	}
}
/**
*
* @param {TemplateNode} node
*/
function read_hydration_instruction(node) {
	if (!node || node.nodeType !== 8) {
		hydration_mismatch();
		throw HYDRATION_ERROR;
	}
	return node.data;
}
//#endregion
//#region node_modules/svelte/src/internal/client/reactivity/equality.js
/** @import { Equals } from '#client' */
/** @type {Equals} */
function equals(value) {
	return value === this.v;
}
/**
* @param {unknown} a
* @param {unknown} b
* @returns {boolean}
*/
function safe_not_equal(a, b) {
	return a != a ? b == b : a !== b || a !== null && typeof a === "object" || typeof a === "function";
}
/** @type {Equals} */
function safe_equals(value) {
	return !safe_not_equal(value, this.v);
}
//#endregion
//#region node_modules/svelte/src/internal/flags/index.js
/** True if experimental.async=true */
var async_mode_flag = false;
/** True if we're not certain that we only have Svelte 5 code in the compilation */
var legacy_mode_flag = false;
//#endregion
//#region node_modules/svelte/src/internal/client/context.js
/** @import { ComponentContext, DevStackEntry, Effect } from '#client' */
/** @type {ComponentContext | null} */
var component_context = null;
/** @param {ComponentContext | null} context */
function set_component_context(context) {
	component_context = context;
}
/**
* Retrieves the context that belongs to the closest parent component with the specified `key`.
* Must be called during component initialisation.
*
* [`createContext`](https://svelte.dev/docs/svelte/svelte#createContext) is a type-safe alternative.
*
* @template T
* @param {any} key
* @returns {T}
*/
function getContext(key) {
	return get_or_init_context_map("getContext").get(key);
}
/**
* @param {Record<string, unknown>} props
* @param {any} runes
* @param {Function} [fn]
* @returns {void}
*/
function push(props, runes = false, fn) {
	component_context = {
		p: component_context,
		i: false,
		c: null,
		e: null,
		s: props,
		x: null,
		r: active_effect,
		l: legacy_mode_flag && !runes ? {
			s: null,
			u: null,
			$: []
		} : null
	};
}
/**
* @template {Record<string, any>} T
* @param {T} [component]
* @returns {T}
*/
function pop(component) {
	var context = component_context;
	var effects = context.e;
	if (effects !== null) {
		context.e = null;
		for (var fn of effects) create_user_effect(fn);
	}
	if (component !== void 0) context.x = component;
	context.i = true;
	component_context = context.p;
	return component ?? {};
}
/** @returns {boolean} */
function is_runes() {
	return !legacy_mode_flag || component_context !== null && component_context.l === null;
}
/**
* @param {string} name
* @returns {Map<unknown, unknown>}
*/
function get_or_init_context_map(name) {
	if (component_context === null) lifecycle_outside_component(name);
	return component_context.c ??= new Map(get_parent_context(component_context) || void 0);
}
/**
* @param {ComponentContext} component_context
* @returns {Map<unknown, unknown> | null}
*/
function get_parent_context(component_context) {
	let parent = component_context.p;
	while (parent !== null) {
		const context_map = parent.c;
		if (context_map !== null) return context_map;
		parent = parent.p;
	}
	return null;
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/task.js
/** @type {Array<() => void>} */
var micro_tasks = [];
function run_micro_tasks() {
	var tasks = micro_tasks;
	micro_tasks = [];
	run_all(tasks);
}
/**
* @param {() => void} fn
*/
function queue_micro_task(fn) {
	if (micro_tasks.length === 0 && !is_flushing_sync) {
		var tasks = micro_tasks;
		queueMicrotask(() => {
			if (tasks === micro_tasks) run_micro_tasks();
		});
	}
	micro_tasks.push(fn);
}
/**
* Synchronously run any queued tasks.
*/
function flush_tasks() {
	while (micro_tasks.length > 0) run_micro_tasks();
}
/**
* @param {unknown} error
*/
function handle_error(error) {
	var effect = active_effect;
	if (effect === null) {
		/** @type {Derived} */ active_reaction.f |= ERROR_VALUE;
		return error;
	}
	if ((effect.f & 32768) === 0 && (effect.f & 4) === 0) throw error;
	invoke_error_boundary(error, effect);
}
/**
* @param {unknown} error
* @param {Effect | null} effect
*/
function invoke_error_boundary(error, effect) {
	while (effect !== null) {
		if ((effect.f & 128) !== 0) {
			if ((effect.f & 32768) === 0) throw error;
			try {
				/** @type {Boundary} */ effect.b.error(error);
				return;
			} catch (e) {
				error = e;
			}
		}
		effect = effect.parent;
	}
	throw error;
}
//#endregion
//#region node_modules/svelte/src/internal/client/reactivity/status.js
/** @import { Derived, Signal } from '#client' */
var STATUS_MASK = ~(DIRTY | MAYBE_DIRTY | CLEAN);
/**
* @param {Signal} signal
* @param {number} status
*/
function set_signal_status(signal, status) {
	signal.f = signal.f & STATUS_MASK | status;
}
/**
* Set a derived's status to CLEAN or MAYBE_DIRTY based on its connection state.
* @param {Derived} derived
*/
function update_derived_status(derived) {
	if ((derived.f & 512) !== 0 || derived.deps === null) set_signal_status(derived, CLEAN);
	else set_signal_status(derived, MAYBE_DIRTY);
}
//#endregion
//#region node_modules/svelte/src/internal/client/reactivity/utils.js
/** @import { Derived, Effect, Value } from '#client' */
/**
* @param {Value[] | null} deps
*/
function clear_marked(deps) {
	if (deps === null) return;
	for (const dep of deps) {
		if ((dep.f & 2) === 0 || (dep.f & 65536) === 0) continue;
		dep.f ^= WAS_MARKED;
		clear_marked(
			/** @type {Derived} */
			dep.deps
		);
	}
}
/**
* @param {Effect} effect
* @param {Set<Effect>} dirty_effects
* @param {Set<Effect>} maybe_dirty_effects
*/
function defer_effect(effect, dirty_effects, maybe_dirty_effects) {
	if ((effect.f & 2048) !== 0) dirty_effects.add(effect);
	else if ((effect.f & 4096) !== 0) maybe_dirty_effects.add(effect);
	clear_marked(effect.deps);
	set_signal_status(effect, CLEAN);
}
//#endregion
//#region node_modules/svelte/src/store/utils.js
/** @import { Readable } from './public' */
/**
* @template T
* @param {Readable<T> | null | undefined} store
* @param {(value: T) => void} run
* @param {(value: T) => void} [invalidate]
* @returns {() => void}
*/
function subscribe_to_store(store, run, invalidate) {
	if (store == null) {
		run(void 0);
		if (invalidate) invalidate(void 0);
		return noop;
	}
	const unsub = untrack(() => store.subscribe(run, invalidate));
	return unsub.unsubscribe ? () => unsub.unsubscribe() : unsub;
}
//#endregion
//#region node_modules/svelte/src/store/shared/index.js
/** @import { Readable, StartStopNotifier, Subscriber, Unsubscriber, Updater, Writable } from '../public.js' */
/** @import { Stores, StoresValues, SubscribeInvalidateTuple } from '../private.js' */
/**
* @type {Array<SubscribeInvalidateTuple<any> | any>}
*/
var subscriber_queue = [];
/**
* Create a `Writable` store that allows both updating and reading by subscription.
*
* @template T
* @param {T} [value] initial value
* @param {StartStopNotifier<T>} [start]
* @returns {Writable<T>}
*/
function writable(value, start = noop) {
	/** @type {Unsubscriber | null} */
	let stop = null;
	/** @type {Set<SubscribeInvalidateTuple<T>>} */
	const subscribers = /* @__PURE__ */ new Set();
	/**
	* @param {T} new_value
	* @returns {void}
	*/
	function set(new_value) {
		if (safe_not_equal(value, new_value)) {
			value = new_value;
			if (stop) {
				const run_queue = !subscriber_queue.length;
				for (const subscriber of subscribers) {
					subscriber[1]();
					subscriber_queue.push(subscriber, value);
				}
				if (run_queue) {
					for (let i = 0; i < subscriber_queue.length; i += 2) subscriber_queue[i][0](subscriber_queue[i + 1]);
					subscriber_queue.length = 0;
				}
			}
		}
	}
	/**
	* @param {Updater<T>} fn
	* @returns {void}
	*/
	function update(fn) {
		set(fn(value));
	}
	/**
	* @param {Subscriber<T>} run
	* @param {() => void} [invalidate]
	* @returns {Unsubscriber}
	*/
	function subscribe(run, invalidate = noop) {
		/** @type {SubscribeInvalidateTuple<T>} */
		const subscriber = [run, invalidate];
		subscribers.add(subscriber);
		if (subscribers.size === 1) stop = start(set, update) || noop;
		run(value);
		return () => {
			subscribers.delete(subscriber);
			if (subscribers.size === 0 && stop) {
				stop();
				stop = null;
			}
		};
	}
	return {
		set,
		update,
		subscribe
	};
}
/**
* Get the current value from a store by subscribing and immediately unsubscribing.
*
* @template T
* @param {Readable<T>} store
* @returns {T}
*/
function get$1(store) {
	let value;
	subscribe_to_store(store, (_) => value = _)();
	return value;
}
//#endregion
//#region node_modules/svelte/src/internal/client/reactivity/store.js
/** @import { StoreReferencesContainer } from '#client' */
/** @import { Store } from '#shared' */
/**
* We set this to `true` when updating a store so that we correctly
* schedule effects if the update takes place inside a `$:` effect
*/
var legacy_is_updating_store = false;
/**
* Whether or not the prop currently being read is a store binding, as in
* `<Child bind:x={$y} />`. If it is, we treat the prop as mutable even in
* runes mode, and skip `binding_property_non_reactive` validation
*/
var is_store_binding = false;
var IS_UNMOUNTED = Symbol("unmounted");
/**
* Gets the current value of a store. If the store isn't subscribed to yet, it will create a proxy
* signal that will be updated when the store is. The store references container is needed to
* track reassignments to stores and to track the correct component context.
* @template V
* @param {Store<V> | null | undefined} store
* @param {string} store_name
* @param {StoreReferencesContainer} stores
* @returns {V}
*/
function store_get(store, store_name, stores) {
	const entry = stores[store_name] ??= {
		store: null,
		source: /* @__PURE__ */ mutable_source(void 0),
		unsubscribe: noop
	};
	if (entry.store !== store && !(IS_UNMOUNTED in stores)) {
		entry.unsubscribe();
		entry.store = store ?? null;
		if (store == null) {
			entry.source.v = void 0;
			entry.unsubscribe = noop;
		} else {
			var is_synchronous_callback = true;
			entry.unsubscribe = subscribe_to_store(store, (v) => {
				if (is_synchronous_callback) entry.source.v = v;
				else set(entry.source, v);
			});
			is_synchronous_callback = false;
		}
	}
	if (store && IS_UNMOUNTED in stores) return get$1(store);
	return get(entry.source);
}
/**
* Unsubscribes from all auto-subscribed stores on destroy
* @returns {[StoreReferencesContainer, ()=>void]}
*/
function setup_stores() {
	/** @type {StoreReferencesContainer} */
	const stores = {};
	function cleanup() {
		teardown(() => {
			for (var store_name in stores) stores[store_name].unsubscribe();
			define_property(stores, IS_UNMOUNTED, {
				enumerable: false,
				value: true
			});
		});
	}
	return [stores, cleanup];
}
/**
* Returns a tuple that indicates whether `fn()` reads a prop that is a store binding.
* Used to prevent `binding_property_non_reactive` validation false positives and
* ensure that these props are treated as mutable even in runes mode
* @template T
* @param {() => T} fn
* @returns {[T, boolean]}
*/
function capture_store_binding(fn) {
	var previous_is_store_binding = is_store_binding;
	try {
		is_store_binding = false;
		return [fn(), is_store_binding];
	} finally {
		is_store_binding = previous_is_store_binding;
	}
}
//#endregion
//#region node_modules/svelte/src/internal/client/reactivity/batch.js
/** @import { Fork } from 'svelte' */
/** @import { Derived, Effect, Reaction, Source, Value } from '#client' */
/** @type {Batch | null} */
var first_batch = null;
/** @type {Batch | null} */
var last_batch = null;
/** @type {Batch | null} */
var current_batch = null;
/**
* This is needed to avoid overwriting inputs
* @type {Batch | null}
*/
var previous_batch = null;
/**
* When time travelling (i.e. working in one batch, while other batches
* still have ongoing work), we ignore the real values of affected
* signals in favour of their values within the batch
* @type {Map<Value, any> | null}
*/
var batch_values = null;
/** @type {Effect | null} */
var last_scheduled_effect = null;
var is_flushing_sync = false;
var is_processing = false;
/**
* During traversal, this is an array. Newly created effects are (if not immediately
* executed) pushed to this array, rather than going through the scheduling
* rigamarole that would cause another turn of the flush loop.
* @type {Effect[] | null}
*/
var collected_effects = null;
/**
* An array of effects that are marked during traversal as a result of a `set`
* (not `internal_set`) call. These will be added to the next batch and
* trigger another `batch.process()`
* @type {Effect[] | null}
* @deprecated when we get rid of legacy mode and stores, we can get rid of this
*/
var legacy_updates = null;
var flush_count = 0;
var uid = 1;
var Batch = class Batch {
	id = uid++;
	/** True as soon as `#process` was called */
	#started = false;
	linked = true;
	/** @type {Batch | null} */
	#prev = null;
	/** @type {Batch | null} */
	#next = null;
	/** @type {Map<Effect, ReturnType<typeof deferred<any>>>} */
	async_deriveds = /* @__PURE__ */ new Map();
	/**
	* The current values of any signals that are updated in this batch.
	* Tuple format: [value, is_derived] (note: is_derived is false for deriveds, too, if they were overridden via assignment)
	* They keys of this map are identical to `this.#previous`
	* @type {Map<Value, [any, boolean]>}
	*/
	current = /* @__PURE__ */ new Map();
	/**
	* The values of any signals (sources and deriveds) that are updated in this batch _before_ those updates took place.
	* They keys of this map are identical to `this.#current`
	* @type {Map<Value, any>}
	*/
	previous = /* @__PURE__ */ new Map();
	/**
	* Async effects which this batch doesn't take into account anymore when calculating blockers,
	* as it has a value for it already.
	* @type {Set<Effect>}
	*/
	unblocked = /* @__PURE__ */ new Set();
	/**
	* When the batch is committed (and the DOM is updated), we need to remove old branches
	* and append new ones by calling the functions added inside (if/each/key/etc) blocks
	* @type {Set<(batch: Batch) => void>}
	*/
	#commit_callbacks = /* @__PURE__ */ new Set();
	/**
	* If a fork is discarded, we need to destroy any effects that are no longer needed
	* @type {Set<(batch: Batch) => void>}
	*/
	#discard_callbacks = /* @__PURE__ */ new Set();
	/**
	* Callbacks that should run only when a fork is committed.
	* @type {Set<(batch: Batch) => void>}
	*/
	#fork_commit_callbacks = /* @__PURE__ */ new Set();
	/**
	* The number of async effects that are currently in flight
	*/
	#pending = 0;
	/**
	* Async effects that are currently in flight, _not_ inside a pending boundary
	* @type {Map<Effect, number>}
	*/
	#blocking_pending = /* @__PURE__ */ new Map();
	/**
	* A deferred that resolves when the batch is committed, used with `settled()`
	* TODO replace with Promise.withResolvers once supported widely enough
	* @type {{ promise: Promise<void>, resolve: (value?: any) => void, reject: (reason: unknown) => void } | null}
	*/
	#deferred = null;
	/**
	* The root effects that need to be flushed
	* @type {Effect[]}
	*/
	#roots = [];
	/**
	* Effects created while this batch was active.
	* @type {Effect[]}
	*/
	#new_effects = [];
	/**
	* Deferred effects (which run after async work has completed) that are DIRTY
	* @type {Set<Effect>}
	*/
	#dirty_effects = /* @__PURE__ */ new Set();
	/**
	* Deferred effects that are MAYBE_DIRTY
	* @type {Set<Effect>}
	*/
	#maybe_dirty_effects = /* @__PURE__ */ new Set();
	/**
	* A map of branches that still exist, but will be destroyed when this batch
	* is committed — we skip over these during `process`.
	* The value contains child effects that were dirty/maybe_dirty before being reset,
	* so they can be rescheduled if the branch survives.
	* @type {Map<Effect, { d: Effect[], m: Effect[] }>}
	*/
	#skipped_branches = /* @__PURE__ */ new Map();
	/**
	* Inverse of #skipped_branches which we need to tell prior batches to unskip them when committing
	* @type {Set<Effect>}
	*/
	#unskipped_branches = /* @__PURE__ */ new Set();
	is_fork = false;
	#decrement_queued = false;
	#is_deferred() {
		if (this.is_fork) return true;
		for (const effect of this.#blocking_pending.keys()) {
			var e = effect;
			var skipped = false;
			while (e.parent !== null) {
				if (this.#skipped_branches.has(e)) {
					skipped = true;
					break;
				}
				e = e.parent;
			}
			if (!skipped) return true;
		}
		return false;
	}
	/**
	* Add an effect to the #skipped_branches map and reset its children
	* @param {Effect} effect
	*/
	skip_effect(effect) {
		if (!this.#skipped_branches.has(effect)) this.#skipped_branches.set(effect, {
			d: [],
			m: []
		});
		this.#unskipped_branches.delete(effect);
	}
	/**
	* Remove an effect from the #skipped_branches map and reschedule
	* any tracked dirty/maybe_dirty child effects
	* @param {Effect} effect
	* @param {(e: Effect) => void} callback
	*/
	unskip_effect(effect, callback = (e) => this.schedule(e)) {
		var tracked = this.#skipped_branches.get(effect);
		if (tracked) {
			this.#skipped_branches.delete(effect);
			for (var e of tracked.d) {
				set_signal_status(e, DIRTY);
				callback(e);
			}
			for (e of tracked.m) {
				set_signal_status(e, MAYBE_DIRTY);
				callback(e);
			}
		}
		this.#unskipped_branches.add(effect);
	}
	#process() {
		this.#started = true;
		if (flush_count++ > 1e3) {
			this.#unlink();
			infinite_loop_guard();
		}
		if (!this.#is_deferred()) {
			for (const e of this.#dirty_effects) {
				this.#maybe_dirty_effects.delete(e);
				set_signal_status(e, DIRTY);
				this.schedule(e);
			}
			for (const e of this.#maybe_dirty_effects) {
				set_signal_status(e, MAYBE_DIRTY);
				this.schedule(e);
			}
		}
		const roots = this.#roots;
		this.#roots = [];
		this.apply();
		/** @type {Effect[]} */
		var effects = collected_effects = [];
		/** @type {Effect[]} */
		var render_effects = [];
		/**
		* @type {Effect[]}
		* @deprecated when we get rid of legacy mode and stores, we can get rid of this
		*/
		var updates = legacy_updates = [];
		for (const root of roots) try {
			this.#traverse(root, effects, render_effects);
		} catch (e) {
			reset_all(root);
			throw e;
		}
		current_batch = null;
		if (updates.length > 0) {
			var batch = Batch.ensure();
			for (const e of updates) batch.schedule(e);
		}
		collected_effects = null;
		legacy_updates = null;
		if (this.#is_deferred()) {
			this.#defer_effects(render_effects);
			this.#defer_effects(effects);
			for (const [e, t] of this.#skipped_branches) reset_branch(e, t);
			if (updates.length > 0)
 /** @type {Batch} */ current_batch.#process();
			return;
		}
		const earlier_batch = this.#find_earlier_batch();
		if (earlier_batch) {
			earlier_batch.#merge(this);
			return;
		}
		this.#dirty_effects.clear();
		this.#maybe_dirty_effects.clear();
		for (const fn of this.#commit_callbacks) fn(this);
		this.#commit_callbacks.clear();
		previous_batch = this;
		flush_queued_effects(render_effects);
		flush_queued_effects(effects);
		previous_batch = null;
		this.#deferred?.resolve();
		var next_batch = current_batch;
		if (this.linked && this.#pending === 0) this.#unlink();
		if (async_mode_flag && !this.linked) {
			this.#commit();
			current_batch = next_batch;
		}
		if (this.#roots.length > 0) {
			if (next_batch === null) {
				next_batch = this;
				this.#link();
			}
			const batch = next_batch;
			batch.#roots.push(...this.#roots.filter((r) => !batch.#roots.includes(r)));
		}
		if (next_batch !== null) next_batch.#process();
	}
	/**
	* Traverse the effect tree, executing effects or stashing
	* them for later execution as appropriate
	* @param {Effect} root
	* @param {Effect[]} effects
	* @param {Effect[]} render_effects
	*/
	#traverse(root, effects, render_effects) {
		root.f ^= CLEAN;
		var effect = root.first;
		while (effect !== null) {
			var flags = effect.f;
			var is_branch = (flags & 96) !== 0;
			if (!(is_branch && (flags & 1024) !== 0 || (flags & 8192) !== 0 || this.#skipped_branches.has(effect)) && effect.fn !== null) {
				if (is_branch) effect.f ^= CLEAN;
				else if ((flags & 4) !== 0) effects.push(effect);
				else if (async_mode_flag && (flags & 16777224) !== 0) render_effects.push(effect);
				else if (is_dirty(effect)) {
					if ((flags & 16) !== 0) this.#maybe_dirty_effects.add(effect);
					update_effect(effect);
				}
				var child = effect.first;
				if (child !== null) {
					effect = child;
					continue;
				}
			}
			while (effect !== null) {
				var next = effect.next;
				if (next !== null) {
					effect = next;
					break;
				}
				effect = effect.parent;
			}
		}
	}
	#find_earlier_batch() {
		var batch = this.#prev;
		while (batch !== null) {
			if (!batch.is_fork) {
				for (const [value, [, is_derived]] of this.current) if (batch.current.has(value) && !is_derived) return batch;
			}
			batch = batch.#prev;
		}
		return null;
	}
	/**
	* @param {Batch} batch
	*/
	#merge(batch) {
		for (const [source, value] of batch.current) {
			if (!this.previous.has(source) && batch.previous.has(source)) this.previous.set(source, batch.previous.get(source));
			this.current.set(source, value);
		}
		for (const [effect, deferred] of batch.async_deriveds) {
			const d = this.async_deriveds.get(effect);
			if (d) deferred.promise.then(d.resolve);
		}
		/**
		* mark all effects that depend on `batch.current`, except the
		* async effects that we just resolved (TODO unless they depend
		* on values in this batch that are NOT in the later batch?).
		* Through this we also will populate the correct #skipped_branches,
		* oncommit callbacks etc, so we don't need to merge them separately.
		* @param {Value} value
		*/
		const mark = (value) => {
			var reactions = value.reactions;
			if (reactions === null) return;
			for (const reaction of reactions) {
				var flags = reaction.f;
				if ((flags & 2) !== 0) mark(reaction);
				else {
					var effect = reaction;
					if (flags & 4194320 && !this.async_deriveds.has(effect)) {
						this.#maybe_dirty_effects.delete(effect);
						set_signal_status(effect, DIRTY);
						this.schedule(effect);
					}
				}
			}
		};
		for (const source of this.current.keys()) mark(source);
		this.oncommit(() => batch.discard());
		batch.#unlink();
		current_batch = this;
		this.#process();
	}
	/**
	* @param {Effect[]} effects
	*/
	#defer_effects(effects) {
		for (var i = 0; i < effects.length; i += 1) defer_effect(effects[i], this.#dirty_effects, this.#maybe_dirty_effects);
	}
	/**
	* Associate a change to a given source with the current
	* batch, noting its previous and current values
	* @param {Value} source
	* @param {any} value
	* @param {boolean} [is_derived]
	*/
	capture(source, value, is_derived = false) {
		if (source.v !== UNINITIALIZED && !this.previous.has(source)) this.previous.set(source, source.v);
		if ((source.f & 8388608) === 0) {
			this.current.set(source, [value, is_derived]);
			batch_values?.set(source, value);
		}
		if (!this.is_fork) source.v = value;
	}
	activate() {
		current_batch = this;
	}
	deactivate() {
		current_batch = null;
		batch_values = null;
	}
	flush() {
		try {
			is_processing = true;
			current_batch = this;
			this.#process();
		} finally {
			flush_count = 0;
			last_scheduled_effect = null;
			collected_effects = null;
			legacy_updates = null;
			is_processing = false;
			current_batch = null;
			batch_values = null;
			old_values.clear();
		}
	}
	discard() {
		for (const fn of this.#discard_callbacks) fn(this);
		this.#discard_callbacks.clear();
		this.#fork_commit_callbacks.clear();
		this.#unlink();
	}
	/**
	* @param {Effect} effect
	*/
	register_created_effect(effect) {
		this.#new_effects.push(effect);
	}
	#commit() {
		this.#unlink();
		for (let batch = first_batch; batch !== null; batch = batch.#next) {
			var is_earlier = batch.id < this.id;
			/** @type {Source[]} */
			var sources = [];
			for (const [source, [value, is_derived]] of this.current) {
				if (batch.current.has(source)) {
					var batch_value = batch.current.get(source)[0];
					if (is_earlier && value !== batch_value) batch.current.set(source, [value, is_derived]);
					else continue;
				}
				sources.push(source);
			}
			if (is_earlier) for (const [effect, deferred] of this.async_deriveds) {
				const d = batch.async_deriveds.get(effect);
				if (d) deferred.promise.then(d.resolve);
			}
			if (!batch.#started) continue;
			var others = [...batch.current.keys()].filter((s) => !this.current.has(s));
			if (others.length === 0) {
				if (is_earlier) batch.discard();
			} else if (sources.length > 0) {
				if (is_earlier) for (const unskipped of this.#unskipped_branches) batch.unskip_effect(unskipped, (e) => {
					if ((e.f & 4194320) !== 0) batch.schedule(e);
					else batch.#defer_effects([e]);
				});
				batch.activate();
				/** @type {Set<Value>} */
				var marked = /* @__PURE__ */ new Set();
				/** @type {Map<Reaction, boolean>} */
				var checked = /* @__PURE__ */ new Map();
				for (var source of sources) mark_effects(source, others, marked, checked);
				checked = /* @__PURE__ */ new Map();
				var current_unequal = [...batch.current.keys()].filter((c) => this.current.has(c) ? this.current.get(c)[0] !== c.v : true);
				if (current_unequal.length > 0) {
					for (const effect of this.#new_effects) if ((effect.f & 155648) === 0 && depends_on(effect, current_unequal, checked)) if ((effect.f & 4194320) !== 0) {
						set_signal_status(effect, DIRTY);
						batch.schedule(effect);
					} else batch.#dirty_effects.add(effect);
				}
				if (batch.#roots.length > 0 && !batch.#decrement_queued) {
					batch.apply();
					for (var root of batch.#roots) batch.#traverse(root, [], []);
					batch.#roots = [];
				}
				batch.deactivate();
			}
		}
	}
	/**
	* @param {boolean} blocking
	* @param {Effect} effect
	*/
	increment(blocking, effect) {
		this.#pending += 1;
		if (blocking) {
			let blocking_pending_count = this.#blocking_pending.get(effect) ?? 0;
			this.#blocking_pending.set(effect, blocking_pending_count + 1);
		}
	}
	/**
	* @param {boolean} blocking
	* @param {Effect} effect
	*/
	decrement(blocking, effect) {
		this.#pending -= 1;
		if (blocking) {
			let blocking_pending_count = this.#blocking_pending.get(effect) ?? 0;
			if (blocking_pending_count === 1) this.#blocking_pending.delete(effect);
			else this.#blocking_pending.set(effect, blocking_pending_count - 1);
		}
		if (this.#decrement_queued) return;
		this.#decrement_queued = true;
		queue_micro_task(() => {
			this.#decrement_queued = false;
			if (this.linked) this.flush();
		});
	}
	/**
	* @param {Set<Effect>} dirty_effects
	* @param {Set<Effect>} maybe_dirty_effects
	*/
	transfer_effects(dirty_effects, maybe_dirty_effects) {
		for (const e of dirty_effects) this.#dirty_effects.add(e);
		for (const e of maybe_dirty_effects) this.#maybe_dirty_effects.add(e);
		dirty_effects.clear();
		maybe_dirty_effects.clear();
	}
	/** @param {(batch: Batch) => void} fn */
	oncommit(fn) {
		this.#commit_callbacks.add(fn);
	}
	/** @param {(batch: Batch) => void} fn */
	ondiscard(fn) {
		this.#discard_callbacks.add(fn);
	}
	/** @param {(batch: Batch) => void} fn */
	on_fork_commit(fn) {
		this.#fork_commit_callbacks.add(fn);
	}
	run_fork_commit_callbacks() {
		for (const fn of this.#fork_commit_callbacks) fn(this);
		this.#fork_commit_callbacks.clear();
	}
	settled() {
		return (this.#deferred ??= deferred()).promise;
	}
	static ensure() {
		if (current_batch === null) {
			const batch = current_batch = new Batch();
			batch.#link();
			if (!is_processing && !is_flushing_sync) queue_micro_task(() => {
				if (!batch.#started) batch.flush();
			});
		}
		return current_batch;
	}
	apply() {
		if (!async_mode_flag || !this.is_fork && this.#prev === null && this.#next === null) {
			batch_values = null;
			return;
		}
		batch_values = /* @__PURE__ */ new Map();
		for (const [source, [value]] of this.current) batch_values.set(source, value);
		for (let batch = first_batch; batch !== null; batch = batch.#next) {
			if (batch === this || batch.is_fork) continue;
			var intersects = false;
			if (batch.id < this.id) for (const [source, [, is_derived]] of batch.current) {
				if (is_derived) continue;
				if (this.current.has(source)) {
					intersects = true;
					break;
				}
			}
			if (!intersects) {
				for (const [source, previous] of batch.previous) if (!batch_values.has(source)) batch_values.set(source, previous);
			}
		}
	}
	/**
	*
	* @param {Effect} effect
	*/
	schedule(effect) {
		last_scheduled_effect = effect;
		if (effect.b?.is_pending && (effect.f & 16777228) !== 0 && (effect.f & 32768) === 0) {
			effect.b.defer_effect(effect);
			return;
		}
		var e = effect;
		while (e.parent !== null) {
			e = e.parent;
			var flags = e.f;
			if (collected_effects !== null && e === active_effect) {
				if (async_mode_flag) return;
				if ((active_reaction === null || (active_reaction.f & 2) === 0) && !legacy_is_updating_store) return;
			}
			if ((flags & 96) !== 0) {
				if ((flags & 1024) === 0) return;
				e.f ^= CLEAN;
			}
		}
		this.#roots.push(e);
	}
	#link() {
		if (last_batch === null) first_batch = last_batch = this;
		else {
			last_batch.#next = this;
			this.#prev = last_batch;
		}
		last_batch = this;
	}
	#unlink() {
		var prev = this.#prev;
		var next = this.#next;
		if (prev === null) first_batch = next;
		else prev.#next = next;
		if (next === null) last_batch = prev;
		else next.#prev = prev;
		this.linked = false;
	}
};
/**
* Synchronously flush any pending updates.
* Returns void if no callback is provided, otherwise returns the result of calling the callback.
* @template [T=void]
* @param {(() => T) | undefined} [fn]
* @returns {T}
*/
function flushSync(fn) {
	var was_flushing_sync = is_flushing_sync;
	is_flushing_sync = true;
	try {
		var result;
		if (fn) {
			if (current_batch !== null && !current_batch.is_fork) current_batch.flush();
			result = fn();
		}
		while (true) {
			flush_tasks();
			if (current_batch === null) return result;
			current_batch.flush();
		}
	} finally {
		is_flushing_sync = was_flushing_sync;
	}
}
function infinite_loop_guard() {
	try {
		effect_update_depth_exceeded();
	} catch (error) {
		invoke_error_boundary(error, last_scheduled_effect);
	}
}
/** @type {Set<Effect> | null} */
var eager_block_effects = null;
/**
* @param {Array<Effect>} effects
* @returns {void}
*/
function flush_queued_effects(effects) {
	var length = effects.length;
	if (length === 0) return;
	var i = 0;
	while (i < length) {
		var effect = effects[i++];
		if ((effect.f & 24576) === 0 && is_dirty(effect)) {
			eager_block_effects = /* @__PURE__ */ new Set();
			update_effect(effect);
			if (effect.deps === null && effect.first === null && effect.nodes === null && effect.teardown === null && effect.ac === null) unlink_effect(effect);
			if (eager_block_effects?.size > 0) {
				old_values.clear();
				for (const e of eager_block_effects) {
					if ((e.f & 24576) !== 0) continue;
					/** @type {Effect[]} */
					const ordered_effects = [e];
					let ancestor = e.parent;
					while (ancestor !== null) {
						if (eager_block_effects.has(ancestor)) {
							eager_block_effects.delete(ancestor);
							ordered_effects.push(ancestor);
						}
						ancestor = ancestor.parent;
					}
					for (let j = ordered_effects.length - 1; j >= 0; j--) {
						const e = ordered_effects[j];
						if ((e.f & 24576) !== 0) continue;
						update_effect(e);
					}
				}
				eager_block_effects.clear();
			}
		}
	}
	eager_block_effects = null;
}
/**
* This is similar to `mark_reactions`, but it only marks async/block effects
* depending on `value` and at least one of the other `sources`, so that
* these effects can re-run after another batch has been committed
* @param {Value} value
* @param {Source[]} sources
* @param {Set<Value>} marked
* @param {Map<Reaction, boolean>} checked
*/
function mark_effects(value, sources, marked, checked) {
	if (marked.has(value)) return;
	marked.add(value);
	if (value.reactions !== null) for (const reaction of value.reactions) {
		const flags = reaction.f;
		if ((flags & 2) !== 0) mark_effects(reaction, sources, marked, checked);
		else if ((flags & 4194320) !== 0 && (flags & 2048) === 0 && depends_on(reaction, sources, checked)) {
			set_signal_status(reaction, DIRTY);
			schedule_effect(reaction);
		}
	}
}
/**
* @param {Reaction} reaction
* @param {Source[]} sources
* @param {Map<Reaction, boolean>} checked
*/
function depends_on(reaction, sources, checked) {
	const depends = checked.get(reaction);
	if (depends !== void 0) return depends;
	if (reaction.deps !== null) for (const dep of reaction.deps) {
		if (includes.call(sources, dep)) return true;
		if ((dep.f & 2) !== 0 && depends_on(dep, sources, checked)) {
			checked.set(dep, true);
			return true;
		}
	}
	checked.set(reaction, false);
	return false;
}
/**
* @param {Effect} effect
* @returns {void}
*/
function schedule_effect(effect) {
	/** @type {Batch} */ current_batch.schedule(effect);
}
/**
* Mark all the effects inside a skipped branch CLEAN, so that
* they can be correctly rescheduled later. Tracks dirty and maybe_dirty
* effects so they can be rescheduled if the branch survives.
* @param {Effect} effect
* @param {{ d: Effect[], m: Effect[] }} tracked
*/
function reset_branch(effect, tracked) {
	if ((effect.f & 32) !== 0 && (effect.f & 1024) !== 0) return;
	if ((effect.f & 2048) !== 0) tracked.d.push(effect);
	else if ((effect.f & 4096) !== 0) tracked.m.push(effect);
	set_signal_status(effect, CLEAN);
	var e = effect.first;
	while (e !== null) {
		reset_branch(e, tracked);
		e = e.next;
	}
}
/**
* Mark an entire effect tree clean following an error
* @param {Effect} effect
*/
function reset_all(effect) {
	set_signal_status(effect, CLEAN);
	var e = effect.first;
	while (e !== null) {
		reset_all(e);
		e = e.next;
	}
}
//#endregion
//#region node_modules/svelte/src/reactivity/create-subscriber.js
/**
* Returns a `subscribe` function that integrates external event-based systems with Svelte's reactivity.
* It's particularly useful for integrating with web APIs like `MediaQuery`, `IntersectionObserver`, or `WebSocket`.
*
* If `subscribe` is called inside an effect (including indirectly, for example inside a getter),
* the `start` callback will be called with an `update` function. Whenever `update` is called, the effect re-runs.
*
* If `start` returns a cleanup function, it will be called when the effect is destroyed.
*
* If `subscribe` is called in multiple effects, `start` will only be called once as long as the effects
* are active, and the returned teardown function will only be called when all effects are destroyed.
*
* It's best understood with an example. Here's an implementation of [`MediaQuery`](https://svelte.dev/docs/svelte/svelte-reactivity#MediaQuery):
*
* ```js
* import { createSubscriber } from 'svelte/reactivity';
* import { on } from 'svelte/events';
*
* export class MediaQuery {
* 	#query;
* 	#subscribe;
*
* 	constructor(query) {
* 		this.#query = window.matchMedia(`(${query})`);
*
* 		this.#subscribe = createSubscriber((update) => {
* 			// when the `change` event occurs, re-run any effects that read `this.current`
* 			const off = on(this.#query, 'change', update);
*
* 			// stop listening when all the effects are destroyed
* 			return () => off();
* 		});
* 	}
*
* 	get current() {
* 		// This makes the getter reactive, if read in an effect
* 		this.#subscribe();
*
* 		// Return the current state of the query, whether or not we're in an effect
* 		return this.#query.matches;
* 	}
* }
* ```
* @param {(update: () => void) => (() => void) | void} start
* @since 5.7.0
*/
function createSubscriber(start) {
	let subscribers = 0;
	let version = source(0);
	/** @type {(() => void) | void} */
	let stop;
	return () => {
		if (effect_tracking()) {
			get(version);
			render_effect(() => {
				if (subscribers === 0) stop = untrack(() => start(() => increment(version)));
				subscribers += 1;
				return () => {
					queue_micro_task(() => {
						subscribers -= 1;
						if (subscribers === 0) {
							stop?.();
							stop = void 0;
							increment(version);
						}
					});
				};
			});
		}
	};
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/blocks/boundary.js
/** @import { Effect, Source, TemplateNode, } from '#client' */
/**
* @typedef {{
* 	 onerror?: ((error: unknown, reset: () => void) => void) | null;
*   failed?: ((anchor: Node, error: () => unknown, reset: () => () => void) => void) | null;
*   pending?: ((anchor: Node) => void) | null;
* }} BoundaryProps
*/
var flags = EFFECT_TRANSPARENT | EFFECT_PRESERVED;
/**
* @param {TemplateNode} node
* @param {BoundaryProps} props
* @param {((anchor: Node) => void)} children
* @param {((error: unknown) => unknown) | undefined} [transform_error]
* @returns {void}
*/
function boundary(node, props, children, transform_error) {
	new Boundary(node, props, children, transform_error);
}
var Boundary = class {
	/** @type {Boundary | null} */
	parent;
	is_pending = false;
	/**
	* API-level transformError transform function. Transforms errors before they reach the `failed` snippet.
	* Inherited from parent boundary, or defaults to identity.
	* @type {(error: unknown) => unknown}
	*/
	transform_error;
	/** @type {TemplateNode} */
	#anchor;
	/** @type {TemplateNode | null} */
	#hydrate_open = hydrating ? hydrate_node : null;
	/** @type {BoundaryProps} */
	#props;
	/** @type {((anchor: Node) => void)} */
	#children;
	/** @type {Effect} */
	#effect;
	/** @type {Effect | null} */
	#main_effect = null;
	/** @type {Effect | null} */
	#pending_effect = null;
	/** @type {Effect | null} */
	#failed_effect = null;
	/** @type {DocumentFragment | null} */
	#offscreen_fragment = null;
	#local_pending_count = 0;
	#pending_count = 0;
	#pending_count_update_queued = false;
	/** @type {Set<Effect>} */
	#dirty_effects = /* @__PURE__ */ new Set();
	/** @type {Set<Effect>} */
	#maybe_dirty_effects = /* @__PURE__ */ new Set();
	/**
	* A source containing the number of pending async deriveds/expressions.
	* Only created if `$effect.pending()` is used inside the boundary,
	* otherwise updating the source results in needless `Batch.ensure()`
	* calls followed by no-op flushes
	* @type {Source<number> | null}
	*/
	#effect_pending = null;
	#effect_pending_subscriber = createSubscriber(() => {
		this.#effect_pending = source(this.#local_pending_count);
		return () => {
			this.#effect_pending = null;
		};
	});
	/**
	* @param {TemplateNode} node
	* @param {BoundaryProps} props
	* @param {((anchor: Node) => void)} children
	* @param {((error: unknown) => unknown) | undefined} [transform_error]
	*/
	constructor(node, props, children, transform_error) {
		this.#anchor = node;
		this.#props = props;
		this.#children = (anchor) => {
			var effect = active_effect;
			effect.b = this;
			effect.f |= 128;
			children(anchor);
		};
		this.parent = active_effect.b;
		this.transform_error = transform_error ?? this.parent?.transform_error ?? ((e) => e);
		this.#effect = block(() => {
			if (hydrating) {
				const comment = this.#hydrate_open;
				hydrate_next();
				const server_rendered_pending = comment.data === "[!";
				if (comment.data.startsWith("[?")) {
					const serialized_error = JSON.parse(comment.data.slice(2));
					this.#hydrate_failed_content(serialized_error);
				} else if (server_rendered_pending) this.#hydrate_pending_content();
				else this.#hydrate_resolved_content();
			} else this.#render();
		}, flags);
		if (hydrating) this.#anchor = hydrate_node;
	}
	#hydrate_resolved_content() {
		try {
			this.#main_effect = branch(() => this.#children(this.#anchor));
		} catch (error) {
			this.error(error);
		}
	}
	/**
	* @param {unknown} error The deserialized error from the server's hydration comment
	*/
	#hydrate_failed_content(error) {
		const failed = this.#props.failed;
		if (!failed) return;
		this.#failed_effect = branch(() => {
			failed(this.#anchor, () => error, () => () => {});
		});
	}
	#hydrate_pending_content() {
		const pending = this.#props.pending;
		if (!pending) return;
		this.is_pending = true;
		this.#pending_effect = branch(() => pending(this.#anchor));
		queue_micro_task(() => {
			var fragment = this.#offscreen_fragment = document.createDocumentFragment();
			var anchor = create_text();
			fragment.append(anchor);
			this.#main_effect = this.#run(() => {
				return branch(() => this.#children(anchor));
			});
			if (this.#pending_count === 0) {
				this.#anchor.before(fragment);
				this.#offscreen_fragment = null;
				pause_effect(this.#pending_effect, () => {
					this.#pending_effect = null;
				});
				this.#resolve(current_batch);
			}
		});
	}
	#render() {
		try {
			this.is_pending = this.has_pending_snippet();
			this.#pending_count = 0;
			this.#local_pending_count = 0;
			this.#main_effect = branch(() => {
				this.#children(this.#anchor);
			});
			if (this.#pending_count > 0) {
				var fragment = this.#offscreen_fragment = document.createDocumentFragment();
				move_effect(this.#main_effect, fragment);
				const pending = this.#props.pending;
				this.#pending_effect = branch(() => pending(this.#anchor));
			} else this.#resolve(current_batch);
		} catch (error) {
			this.error(error);
		}
	}
	/**
	* @param {Batch} batch
	*/
	#resolve(batch) {
		this.is_pending = false;
		batch.transfer_effects(this.#dirty_effects, this.#maybe_dirty_effects);
	}
	/**
	* Defer an effect inside a pending boundary until the boundary resolves
	* @param {Effect} effect
	*/
	defer_effect(effect) {
		defer_effect(effect, this.#dirty_effects, this.#maybe_dirty_effects);
	}
	/**
	* Returns `false` if the effect exists inside a boundary whose pending snippet is shown
	* @returns {boolean}
	*/
	is_rendered() {
		return !this.is_pending && (!this.parent || this.parent.is_rendered());
	}
	has_pending_snippet() {
		return !!this.#props.pending;
	}
	/**
	* @template T
	* @param {() => T} fn
	*/
	#run(fn) {
		var previous_effect = active_effect;
		var previous_reaction = active_reaction;
		var previous_ctx = component_context;
		set_active_effect(this.#effect);
		set_active_reaction(this.#effect);
		set_component_context(this.#effect.ctx);
		try {
			Batch.ensure();
			return fn();
		} catch (e) {
			handle_error(e);
			return null;
		} finally {
			set_active_effect(previous_effect);
			set_active_reaction(previous_reaction);
			set_component_context(previous_ctx);
		}
	}
	/**
	* Updates the pending count associated with the currently visible pending snippet,
	* if any, such that we can replace the snippet with content once work is done
	* @param {1 | -1} d
	* @param {Batch} batch
	*/
	#update_pending_count(d, batch) {
		if (!this.has_pending_snippet()) {
			if (this.parent) this.parent.#update_pending_count(d, batch);
			return;
		}
		this.#pending_count += d;
		if (this.#pending_count === 0) {
			this.#resolve(batch);
			if (this.#pending_effect) pause_effect(this.#pending_effect, () => {
				this.#pending_effect = null;
			});
			if (this.#offscreen_fragment) {
				this.#anchor.before(this.#offscreen_fragment);
				this.#offscreen_fragment = null;
			}
		}
	}
	/**
	* Update the source that powers `$effect.pending()` inside this boundary,
	* and controls when the current `pending` snippet (if any) is removed.
	* Do not call from inside the class
	* @param {1 | -1} d
	* @param {Batch} batch
	*/
	update_pending_count(d, batch) {
		this.#update_pending_count(d, batch);
		this.#local_pending_count += d;
		if (!this.#effect_pending || this.#pending_count_update_queued) return;
		this.#pending_count_update_queued = true;
		queue_micro_task(() => {
			this.#pending_count_update_queued = false;
			if (this.#effect_pending) internal_set(this.#effect_pending, this.#local_pending_count);
		});
	}
	get_effect_pending() {
		this.#effect_pending_subscriber();
		return get(this.#effect_pending);
	}
	/** @param {unknown} error */
	error(error) {
		if (!this.#props.onerror && !this.#props.failed) throw error;
		if (current_batch?.is_fork) {
			if (this.#main_effect) current_batch.skip_effect(this.#main_effect);
			if (this.#pending_effect) current_batch.skip_effect(this.#pending_effect);
			if (this.#failed_effect) current_batch.skip_effect(this.#failed_effect);
			current_batch.on_fork_commit(() => {
				this.#handle_error(error);
			});
		} else this.#handle_error(error);
	}
	/**
	* @param {unknown} error
	*/
	#handle_error(error) {
		if (this.#main_effect) {
			destroy_effect(this.#main_effect);
			this.#main_effect = null;
		}
		if (this.#pending_effect) {
			destroy_effect(this.#pending_effect);
			this.#pending_effect = null;
		}
		if (this.#failed_effect) {
			destroy_effect(this.#failed_effect);
			this.#failed_effect = null;
		}
		if (hydrating) {
			set_hydrate_node(this.#hydrate_open);
			next();
			set_hydrate_node(skip_nodes());
		}
		var onerror = this.#props.onerror;
		let failed = this.#props.failed;
		var did_reset = false;
		var calling_on_error = false;
		const reset = () => {
			if (did_reset) {
				svelte_boundary_reset_noop();
				return;
			}
			did_reset = true;
			if (calling_on_error) svelte_boundary_reset_onerror();
			if (this.#failed_effect !== null) pause_effect(this.#failed_effect, () => {
				this.#failed_effect = null;
			});
			this.#run(() => {
				this.#render();
			});
		};
		/** @param {unknown} transformed_error */
		const handle_error_result = (transformed_error) => {
			try {
				calling_on_error = true;
				onerror?.(transformed_error, reset);
				calling_on_error = false;
			} catch (error) {
				invoke_error_boundary(error, this.#effect && this.#effect.parent);
			}
			if (failed) this.#failed_effect = this.#run(() => {
				try {
					return branch(() => {
						var effect = active_effect;
						effect.b = this;
						effect.f |= 128;
						failed(this.#anchor, () => transformed_error, () => reset);
					});
				} catch (error) {
					invoke_error_boundary(error, this.#effect.parent);
					return null;
				}
			});
		};
		queue_micro_task(() => {
			/** @type {unknown} */
			var result;
			try {
				result = this.transform_error(error);
			} catch (e) {
				invoke_error_boundary(e, this.#effect && this.#effect.parent);
				return;
			}
			if (result !== null && typeof result === "object" && typeof result.then === "function")
 /** @type {any} */ result.then(
				handle_error_result,
				/** @param {unknown} e */
				(e) => invoke_error_boundary(e, this.#effect && this.#effect.parent)
			);
			else handle_error_result(result);
		});
	}
};
//#endregion
//#region node_modules/svelte/src/internal/client/reactivity/async.js
/** @import { Blocker, Effect, Value } from '#client' */
/**
* @param {Blocker[]} blockers
* @param {Array<() => any>} sync
* @param {Array<() => Promise<any>>} async
* @param {(values: Value[]) => any} fn
*/
function flatten(blockers, sync, async, fn) {
	const d = is_runes() ? derived : derived_safe_equal;
	var pending = blockers.filter((b) => !b.settled);
	if (async.length === 0 && pending.length === 0) {
		fn(sync.map(d));
		return;
	}
	var parent = active_effect;
	var restore = capture();
	var blocker_promise = pending.length === 1 ? pending[0].promise : pending.length > 1 ? Promise.all(pending.map((b) => b.promise)) : null;
	/** @param {Value[]} values */
	function finish(values) {
		if ((parent.f & 16384) !== 0) return;
		restore();
		try {
			fn(values);
		} catch (error) {
			invoke_error_boundary(error, parent);
		}
		unset_context();
	}
	var decrement_pending = increment_pending();
	if (async.length === 0) {
		/** @type {Promise<any>} */ blocker_promise.then(() => finish(sync.map(d))).finally(decrement_pending);
		return;
	}
	function run() {
		Promise.all(async.map((expression) => /* @__PURE__ */ async_derived(expression))).then((result) => finish([...sync.map(d), ...result])).catch((error) => invoke_error_boundary(error, parent)).finally(decrement_pending);
	}
	if (blocker_promise) blocker_promise.then(() => {
		restore();
		run();
		unset_context();
	});
	else run();
}
/**
* Captures the current effect context so that we can restore it after
* some asynchronous work has happened (so that e.g. `await a + b`
* causes `b` to be registered as a dependency).
*/
function capture() {
	var previous_effect = active_effect;
	var previous_reaction = active_reaction;
	var previous_component_context = component_context;
	var previous_batch = current_batch;
	return function restore(activate_batch = true) {
		set_active_effect(previous_effect);
		set_active_reaction(previous_reaction);
		set_component_context(previous_component_context);
		if (activate_batch && (previous_effect.f & 16384) === 0) {
			previous_batch?.activate();
			previous_batch?.apply();
		}
	};
}
function unset_context(deactivate_batch = true) {
	set_active_effect(null);
	set_active_reaction(null);
	set_component_context(null);
	if (deactivate_batch) current_batch?.deactivate();
}
/**
* @returns {(skip?: boolean) => void}
*/
function increment_pending() {
	var effect = active_effect;
	var boundary = effect.b;
	var batch = current_batch;
	var blocking = boundary.is_rendered();
	boundary.update_pending_count(1, batch);
	batch.increment(blocking, effect);
	return () => {
		boundary.update_pending_count(-1, batch);
		batch.decrement(blocking, effect);
	};
}
/**
* @template V
* @param {() => V} fn
* @returns {Derived<V>}
*/
/* @__NO_SIDE_EFFECTS__ */
function derived(fn) {
	var flags = 2 | DIRTY;
	if (active_effect !== null) active_effect.f |= EFFECT_PRESERVED;
	return {
		ctx: component_context,
		deps: null,
		effects: null,
		equals,
		f: flags,
		fn,
		reactions: null,
		rv: 0,
		v: UNINITIALIZED,
		wv: 0,
		parent: active_effect,
		ac: null
	};
}
var OBSOLETE = Symbol("obsolete");
/**
* @template V
* @param {() => V | Promise<V>} fn
* @param {string} [label]
* @param {string} [location] If provided, print a warning if the value is not read immediately after update
* @returns {Promise<Source<V>>}
*/
/* @__NO_SIDE_EFFECTS__ */
function async_derived(fn, label, location) {
	let parent = active_effect;
	if (parent === null) async_derived_orphan();
	var promise = void 0;
	var signal = source(UNINITIALIZED);
	var should_suspend = !active_reaction;
	/** @type {Set<ReturnType<typeof deferred<V>>>} */
	var deferreds = /* @__PURE__ */ new Set();
	async_effect(() => {
		var effect = active_effect;
		/** @type {ReturnType<typeof deferred<V>>} */
		var d = deferred();
		promise = d.promise;
		try {
			Promise.resolve(fn()).then(d.resolve, (e) => {
				if (e !== STALE_REACTION) d.reject(e);
			}).finally(unset_context);
		} catch (error) {
			d.reject(error);
			unset_context();
		}
		var batch = current_batch;
		if (should_suspend) {
			if ((effect.f & 32768) !== 0) var decrement_pending = increment_pending();
			if (parent.b.is_rendered()) batch.async_deriveds.get(effect)?.reject(OBSOLETE);
			else for (const d of deferreds.values()) d.reject(OBSOLETE);
			deferreds.add(d);
			batch.async_deriveds.set(effect, d);
		}
		/**
		* @param {any} value
		* @param {unknown} error
		*/
		const handler = (value, error = void 0) => {
			decrement_pending?.();
			deferreds.delete(d);
			if (error === OBSOLETE) return;
			batch.activate();
			if (error) {
				signal.f |= ERROR_VALUE;
				internal_set(signal, error);
			} else {
				if ((signal.f & 8388608) !== 0) signal.f ^= ERROR_VALUE;
				internal_set(signal, value);
			}
			batch.deactivate();
		};
		d.promise.then(handler, (e) => handler(null, e || "unknown"));
	});
	teardown(() => {
		for (const d of deferreds) d.reject(OBSOLETE);
	});
	return new Promise((fulfil) => {
		/** @param {Promise<V>} p */
		function next(p) {
			function go() {
				if (p === promise) fulfil(signal);
				else next(promise);
			}
			p.then(go, go);
		}
		next(promise);
	});
}
/**
* @template V
* @param {() => V} fn
* @returns {Derived<V>}
*/
/* @__NO_SIDE_EFFECTS__ */
function user_derived(fn) {
	const d = /* @__PURE__ */ derived(fn);
	if (!async_mode_flag) push_reaction_value(d);
	return d;
}
/**
* @template V
* @param {() => V} fn
* @returns {Derived<V>}
*/
/* @__NO_SIDE_EFFECTS__ */
function derived_safe_equal(fn) {
	const signal = /* @__PURE__ */ derived(fn);
	signal.equals = safe_equals;
	return signal;
}
/**
* @param {Derived} derived
* @returns {void}
*/
function destroy_derived_effects(derived) {
	var effects = derived.effects;
	if (effects !== null) {
		derived.effects = null;
		for (var i = 0; i < effects.length; i += 1) destroy_effect(effects[i]);
	}
}
/**
* @template T
* @param {Derived} derived
* @returns {T}
*/
function execute_derived(derived) {
	var value;
	var prev_active_effect = active_effect;
	var parent = derived.parent;
	if (!is_destroying_effect && parent !== null && derived.v !== UNINITIALIZED && (parent.f & 24576) !== 0) {
		derived_inert();
		return derived.v;
	}
	set_active_effect(parent);
	try {
		derived.f &= ~WAS_MARKED;
		destroy_derived_effects(derived);
		value = update_reaction(derived);
	} finally {
		set_active_effect(prev_active_effect);
	}
	return value;
}
/**
* @param {Derived} derived
* @returns {void}
*/
function update_derived(derived) {
	var value = execute_derived(derived);
	if (!derived.equals(value)) {
		derived.wv = increment_write_version();
		if (!current_batch?.is_fork || derived.deps === null) {
			if (current_batch !== null) {
				current_batch.capture(derived, value, true);
				previous_batch?.capture(derived, value, true);
			} else derived.v = value;
			if (derived.deps === null) {
				set_signal_status(derived, CLEAN);
				return;
			}
		}
	}
	if (is_destroying_effect) return;
	if (batch_values !== null) {
		if (effect_tracking() || current_batch?.is_fork) batch_values.set(derived, value);
	} else update_derived_status(derived);
}
/**
* @param {Derived} derived
*/
function freeze_derived_effects(derived) {
	if (derived.effects === null) return;
	for (const e of derived.effects) if (e.teardown || e.ac) {
		e.teardown?.();
		e.ac?.abort(STALE_REACTION);
		if (e.fn !== null) e.teardown = noop;
		e.ac = null;
		remove_reactions(e, 0);
		destroy_effect_children(e);
	}
}
/**
* @param {Derived} derived
*/
function unfreeze_derived_effects(derived) {
	if (derived.effects === null) return;
	for (const e of derived.effects) if (e.teardown && e.fn !== null) update_effect(e);
}
//#endregion
//#region node_modules/svelte/src/internal/client/reactivity/sources.js
/** @import { Derived, Effect, Source, Value } from '#client' */
/** @type {Set<Effect>} */
var eager_effects = /* @__PURE__ */ new Set();
/** @type {Map<Source, any>} */
var old_values = /* @__PURE__ */ new Map();
var eager_effects_deferred = false;
/**
* @template V
* @param {V} v
* @param {Error | null} [stack]
* @returns {Source<V>}
*/
function source(v, stack) {
	return {
		f: 0,
		v,
		reactions: null,
		equals,
		rv: 0,
		wv: 0
	};
}
/**
* @template V
* @param {V} v
* @param {Error | null} [stack]
*/
/* @__NO_SIDE_EFFECTS__ */
function state(v, stack) {
	const s = source(v, stack);
	push_reaction_value(s);
	return s;
}
/**
* @template V
* @param {V} initial_value
* @param {boolean} [immutable]
* @returns {Source<V>}
*/
/* @__NO_SIDE_EFFECTS__ */
function mutable_source(initial_value, immutable = false, trackable = true) {
	const s = source(initial_value);
	if (!immutable) s.equals = safe_equals;
	if (legacy_mode_flag && trackable && component_context !== null && component_context.l !== null) (component_context.l.s ??= []).push(s);
	return s;
}
/**
* @template V
* @param {Source<V>} source
* @param {V} value
* @param {boolean} [should_proxy]
* @returns {V}
*/
function set(source, value, should_proxy = false) {
	if (active_reaction !== null && (!untracking || (active_reaction.f & 131072) !== 0) && is_runes() && (active_reaction.f & 4325394) !== 0 && (current_sources === null || !includes.call(current_sources, source))) state_unsafe_mutation();
	return internal_set(source, should_proxy ? proxy(value) : value, legacy_updates);
}
/**
* @template V
* @param {Source<V>} source
* @param {V} value
* @param {Effect[] | null} [updated_during_traversal]
* @returns {V}
*/
function internal_set(source, value, updated_during_traversal = null) {
	if (!source.equals(value)) {
		old_values.set(source, is_destroying_effect ? value : source.v);
		var batch = Batch.ensure();
		batch.capture(source, value);
		if ((source.f & 2) !== 0) {
			const derived = source;
			if ((source.f & 2048) !== 0) execute_derived(derived);
			if (batch_values === null) update_derived_status(derived);
		}
		source.wv = increment_write_version();
		mark_reactions(source, DIRTY, updated_during_traversal);
		if (is_runes() && active_effect !== null && (active_effect.f & 1024) !== 0 && (active_effect.f & 96) === 0) if (untracked_writes === null) set_untracked_writes([source]);
		else untracked_writes.push(source);
		if (!batch.is_fork && eager_effects.size > 0 && !eager_effects_deferred) flush_eager_effects();
	}
	return value;
}
function flush_eager_effects() {
	eager_effects_deferred = false;
	for (const effect of eager_effects) {
		if ((effect.f & 1024) !== 0) set_signal_status(effect, MAYBE_DIRTY);
		let dirty;
		try {
			dirty = is_dirty(effect);
		} catch {
			dirty = true;
		}
		if (dirty) update_effect(effect);
	}
	eager_effects.clear();
}
/**
* Silently (without using `get`) increment a source
* @param {Source<number>} source
*/
function increment(source) {
	set(source, source.v + 1);
}
/**
* @param {Value} signal
* @param {number} status should be DIRTY or MAYBE_DIRTY
* @param {Effect[] | null} updated_during_traversal
* @returns {void}
*/
function mark_reactions(signal, status, updated_during_traversal) {
	var reactions = signal.reactions;
	if (reactions === null) return;
	var runes = is_runes();
	var length = reactions.length;
	for (var i = 0; i < length; i++) {
		var reaction = reactions[i];
		var flags = reaction.f;
		if (!runes && reaction === active_effect) continue;
		var not_dirty = (flags & DIRTY) === 0;
		if (not_dirty) set_signal_status(reaction, status);
		if ((flags & 131072) !== 0) eager_effects.add(reaction);
		else if ((flags & 2) !== 0) {
			var derived = reaction;
			batch_values?.delete(derived);
			if ((flags & 65536) === 0) {
				if (flags & 512 && (active_effect === null || (active_effect.f & 2097152) === 0)) reaction.f |= WAS_MARKED;
				mark_reactions(derived, MAYBE_DIRTY, updated_during_traversal);
			}
		} else if (not_dirty) {
			var effect = reaction;
			if ((flags & 16) !== 0 && eager_block_effects !== null) eager_block_effects.add(effect);
			if (updated_during_traversal !== null) updated_during_traversal.push(effect);
			else schedule_effect(effect);
		}
	}
}
/**
* @template T
* @param {T} value
* @returns {T}
*/
function proxy(value) {
	if (typeof value !== "object" || value === null || STATE_SYMBOL in value) return value;
	const prototype = get_prototype_of(value);
	if (prototype !== object_prototype && prototype !== array_prototype) return value;
	/** @type {Map<any, Source<any>>} */
	var sources = /* @__PURE__ */ new Map();
	var is_proxied_array = is_array(value);
	var version = /* @__PURE__ */ state(0);
	var stack = null;
	var parent_version = update_version;
	/**
	* Executes the proxy in the context of the reaction it was originally created in, if any
	* @template T
	* @param {() => T} fn
	*/
	var with_parent = (fn) => {
		if (update_version === parent_version) return fn();
		var reaction = active_reaction;
		var version = update_version;
		set_active_reaction(null);
		set_update_version(parent_version);
		var result = fn();
		set_active_reaction(reaction);
		set_update_version(version);
		return result;
	};
	if (is_proxied_array) sources.set("length", /* @__PURE__ */ state(
		/** @type {any[]} */
		value.length,
		stack
	));
	return new Proxy(value, {
		defineProperty(_, prop, descriptor) {
			if (!("value" in descriptor) || descriptor.configurable === false || descriptor.enumerable === false || descriptor.writable === false) state_descriptors_fixed();
			var s = sources.get(prop);
			if (s === void 0) with_parent(() => {
				var s = /* @__PURE__ */ state(descriptor.value, stack);
				sources.set(prop, s);
				return s;
			});
			else set(s, descriptor.value, true);
			return true;
		},
		deleteProperty(target, prop) {
			var s = sources.get(prop);
			if (s === void 0) {
				if (prop in target) {
					const s = with_parent(() => /* @__PURE__ */ state(UNINITIALIZED, stack));
					sources.set(prop, s);
					increment(version);
				}
			} else {
				set(s, UNINITIALIZED);
				increment(version);
			}
			return true;
		},
		get(target, prop, receiver) {
			if (prop === STATE_SYMBOL) return value;
			var s = sources.get(prop);
			var exists = prop in target;
			if (s === void 0 && (!exists || get_descriptor(target, prop)?.writable)) {
				s = with_parent(() => {
					return /* @__PURE__ */ state(proxy(exists ? target[prop] : UNINITIALIZED), stack);
				});
				sources.set(prop, s);
			}
			if (s !== void 0) {
				var v = get(s);
				return v === UNINITIALIZED ? void 0 : v;
			}
			return Reflect.get(target, prop, receiver);
		},
		getOwnPropertyDescriptor(target, prop) {
			var descriptor = Reflect.getOwnPropertyDescriptor(target, prop);
			if (descriptor && "value" in descriptor) {
				var s = sources.get(prop);
				if (s) descriptor.value = get(s);
			} else if (descriptor === void 0) {
				var source = sources.get(prop);
				var value = source?.v;
				if (source !== void 0 && value !== UNINITIALIZED) return {
					enumerable: true,
					configurable: true,
					value,
					writable: true
				};
			}
			return descriptor;
		},
		has(target, prop) {
			if (prop === STATE_SYMBOL) return true;
			var s = sources.get(prop);
			var has = s !== void 0 && s.v !== UNINITIALIZED || Reflect.has(target, prop);
			if (s !== void 0 || active_effect !== null && (!has || get_descriptor(target, prop)?.writable)) {
				if (s === void 0) {
					s = with_parent(() => {
						return /* @__PURE__ */ state(has ? proxy(target[prop]) : UNINITIALIZED, stack);
					});
					sources.set(prop, s);
				}
				if (get(s) === UNINITIALIZED) return false;
			}
			return has;
		},
		set(target, prop, value, receiver) {
			var s = sources.get(prop);
			var has = prop in target;
			if (is_proxied_array && prop === "length") for (var i = value; i < s.v; i += 1) {
				var other_s = sources.get(i + "");
				if (other_s !== void 0) set(other_s, UNINITIALIZED);
				else if (i in target) {
					other_s = with_parent(() => /* @__PURE__ */ state(UNINITIALIZED, stack));
					sources.set(i + "", other_s);
				}
			}
			if (s === void 0) {
				if (!has || get_descriptor(target, prop)?.writable) {
					s = with_parent(() => /* @__PURE__ */ state(void 0, stack));
					set(s, proxy(value));
					sources.set(prop, s);
				}
			} else {
				has = s.v !== UNINITIALIZED;
				var p = with_parent(() => proxy(value));
				set(s, p);
			}
			var descriptor = Reflect.getOwnPropertyDescriptor(target, prop);
			if (descriptor?.set) descriptor.set.call(receiver, value);
			if (!has) {
				if (is_proxied_array && typeof prop === "string") {
					var ls = sources.get("length");
					var n = Number(prop);
					if (Number.isInteger(n) && n >= ls.v) set(ls, n + 1);
				}
				increment(version);
			}
			return true;
		},
		ownKeys(target) {
			get(version);
			var own_keys = Reflect.ownKeys(target).filter((key) => {
				var source = sources.get(key);
				return source === void 0 || source.v !== UNINITIALIZED;
			});
			for (var [key, source] of sources) if (source.v !== UNINITIALIZED && !(key in target)) own_keys.push(key);
			return own_keys;
		},
		setPrototypeOf() {
			state_prototype_fixed();
		}
	});
}
/**
* @param {any} value
*/
function get_proxied_value(value) {
	try {
		if (value !== null && typeof value === "object" && STATE_SYMBOL in value) return value[STATE_SYMBOL];
	} catch {}
	return value;
}
/**
* @param {any} a
* @param {any} b
*/
function is(a, b) {
	return Object.is(get_proxied_value(a), get_proxied_value(b));
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/operations.js
/** @import { Effect, TemplateNode } from '#client' */
/** @type {Window} */
var $window;
/** @type {Document} */
var $document;
/** @type {boolean} */
var is_firefox;
/** @type {() => Node | null} */
var first_child_getter;
/** @type {() => Node | null} */
var next_sibling_getter;
/**
* Initialize these lazily to avoid issues when using the runtime in a server context
* where these globals are not available while avoiding a separate server entry point
*/
function init_operations() {
	if ($window !== void 0) return;
	$window = window;
	$document = document;
	is_firefox = /Firefox/.test(navigator.userAgent);
	var element_prototype = Element.prototype;
	var node_prototype = Node.prototype;
	var text_prototype = Text.prototype;
	first_child_getter = get_descriptor(node_prototype, "firstChild").get;
	next_sibling_getter = get_descriptor(node_prototype, "nextSibling").get;
	if (is_extensible(element_prototype)) {
		/** @type {any} */ element_prototype[CLASS_CACHE] = void 0;
		/** @type {any} */ element_prototype[ATTRIBUTES_CACHE] = null;
		/** @type {any} */ element_prototype[STYLE_CACHE] = void 0;
		element_prototype.__e = void 0;
	}
	if (is_extensible(text_prototype))
 /** @type {any} */ text_prototype[TEXT_CACHE] = void 0;
}
/**
* @param {string} value
* @returns {Text}
*/
function create_text(value = "") {
	return document.createTextNode(value);
}
/**
* @template {Node} N
* @param {N} node
*/
/* @__NO_SIDE_EFFECTS__ */
function get_first_child(node) {
	return first_child_getter.call(node);
}
/**
* @template {Node} N
* @param {N} node
*/
/* @__NO_SIDE_EFFECTS__ */
function get_next_sibling(node) {
	return next_sibling_getter.call(node);
}
/**
* Don't mark this as side-effect-free, hydration needs to walk all nodes
* @template {Node} N
* @param {N} node
* @param {boolean} is_text
* @returns {TemplateNode | null}
*/
function child(node, is_text) {
	if (!hydrating) return /* @__PURE__ */ get_first_child(node);
	var child = /* @__PURE__ */ get_first_child(hydrate_node);
	if (child === null) child = hydrate_node.appendChild(create_text());
	else if (is_text && child.nodeType !== 3) {
		var text = create_text();
		child?.before(text);
		set_hydrate_node(text);
		return text;
	}
	if (is_text) merge_text_nodes(child);
	set_hydrate_node(child);
	return child;
}
/**
* Don't mark this as side-effect-free, hydration needs to walk all nodes
* @param {TemplateNode} node
* @param {boolean} [is_text]
* @returns {TemplateNode | null}
*/
function first_child(node, is_text = false) {
	if (!hydrating) {
		var first = /* @__PURE__ */ get_first_child(node);
		if (first instanceof Comment && first.data === "") return /* @__PURE__ */ get_next_sibling(first);
		return first;
	}
	if (is_text) {
		if (hydrate_node?.nodeType !== 3) {
			var text = create_text();
			hydrate_node?.before(text);
			set_hydrate_node(text);
			return text;
		}
		merge_text_nodes(hydrate_node);
	}
	return hydrate_node;
}
/**
* Don't mark this as side-effect-free, hydration needs to walk all nodes
* @param {TemplateNode} node
* @param {number} count
* @param {boolean} is_text
* @returns {TemplateNode | null}
*/
function sibling(node, count = 1, is_text = false) {
	let next_sibling = hydrating ? hydrate_node : node;
	var last_sibling;
	while (count--) {
		last_sibling = next_sibling;
		next_sibling = /* @__PURE__ */ get_next_sibling(next_sibling);
	}
	if (!hydrating) return next_sibling;
	if (is_text) {
		if (next_sibling?.nodeType !== 3) {
			var text = create_text();
			if (next_sibling === null) last_sibling?.after(text);
			else next_sibling.before(text);
			set_hydrate_node(text);
			return text;
		}
		merge_text_nodes(next_sibling);
	}
	set_hydrate_node(next_sibling);
	return next_sibling;
}
/**
* @template {Node} N
* @param {N} node
* @returns {void}
*/
function clear_text_content(node) {
	node.textContent = "";
}
/**
* Returns `true` if we're updating the current block, for example `condition` in
* an `{#if condition}` block just changed. In this case, the branch should be
* appended (or removed) at the same time as other updates within the
* current `<svelte:boundary>`
*/
function should_defer_append() {
	if (!async_mode_flag) return false;
	if (eager_block_effects !== null) return false;
	return (active_effect.f & REACTION_RAN) !== 0;
}
/**
* @template {keyof HTMLElementTagNameMap | string} T
* @param {T} tag
* @param {string} [namespace]
* @param {string} [is]
* @returns {T extends keyof HTMLElementTagNameMap ? HTMLElementTagNameMap[T] : Element}
*/
function create_element(tag, namespace, is) {
	let options = is ? { is } : void 0;
	return document.createElementNS(namespace ?? "http://www.w3.org/1999/xhtml", tag, options);
}
/**
* Browsers split text nodes larger than 65536 bytes when parsing.
* For hydration to succeed, we need to stitch them back together
* @param {Text} text
*/
function merge_text_nodes(text) {
	if (text.nodeValue.length < 65536) return;
	let next = text.nextSibling;
	while (next !== null && next.nodeType === 3) {
		next.remove();
		/** @type {string} */ text.nodeValue += next.nodeValue;
		next = text.nextSibling;
	}
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/elements/misc.js
/**
* @param {HTMLElement} dom
* @param {boolean} value
* @returns {void}
*/
function autofocus(dom, value) {
	if (value) {
		const body = document.body;
		dom.autofocus = true;
		queue_micro_task(() => {
			if (document.activeElement === body) dom.focus();
		});
	}
}
/**
* The child of a textarea actually corresponds to the defaultValue property, so we need
* to remove it upon hydration to avoid a bug when someone resets the form value.
* @param {HTMLTextAreaElement} dom
* @returns {void}
*/
function remove_textarea_child(dom) {
	if (hydrating && /* @__PURE__ */ get_first_child(dom) !== null) clear_text_content(dom);
}
var listening_to_form_reset = false;
function add_form_reset_listener() {
	if (!listening_to_form_reset) {
		listening_to_form_reset = true;
		document.addEventListener("reset", (evt) => {
			Promise.resolve().then(() => {
				if (!evt.defaultPrevented) for (const e of evt.target.elements)
 /** @type {any} */ e[FORM_RESET_HANDLER]?.();
			});
		}, { capture: true });
	}
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/elements/bindings/shared.js
/**
* @template T
* @param {() => T} fn
*/
function without_reactive_context(fn) {
	var previous_reaction = active_reaction;
	var previous_effect = active_effect;
	set_active_reaction(null);
	set_active_effect(null);
	try {
		return fn();
	} finally {
		set_active_reaction(previous_reaction);
		set_active_effect(previous_effect);
	}
}
/**
* Listen to the given event, and then instantiate a global form reset listener if not already done,
* to notify all bindings when the form is reset
* @param {HTMLElement} element
* @param {string} event
* @param {(is_reset?: true) => void} handler
* @param {(is_reset?: true) => void} [on_reset]
*/
function listen_to_event_and_reset_event(element, event, handler, on_reset = handler) {
	element.addEventListener(event, () => without_reactive_context(handler));
	const prev = element[FORM_RESET_HANDLER];
	if (prev)
 /** @type {any} */ element[FORM_RESET_HANDLER] = () => {
		prev();
		on_reset(true);
	};
	else
 /** @type {any} */ element[FORM_RESET_HANDLER] = () => on_reset(true);
	add_form_reset_listener();
}
//#endregion
//#region node_modules/svelte/src/internal/client/reactivity/effects.js
/** @import { Blocker, ComponentContext, ComponentContextLegacy, Derived, Effect, TemplateNode, TransitionManager } from '#client' */
/**
* @param {'$effect' | '$effect.pre' | '$inspect'} rune
*/
function validate_effect(rune) {
	if (active_effect === null) {
		if (active_reaction === null) effect_orphan(rune);
		effect_in_unowned_derived();
	}
	if (is_destroying_effect) effect_in_teardown(rune);
}
/**
* @param {Effect} effect
* @param {Effect} parent_effect
*/
function push_effect(effect, parent_effect) {
	var parent_last = parent_effect.last;
	if (parent_last === null) parent_effect.last = parent_effect.first = effect;
	else {
		parent_last.next = effect;
		effect.prev = parent_last;
		parent_effect.last = effect;
	}
}
/**
* @param {number} type
* @param {null | (() => void | (() => void))} fn
* @returns {Effect}
*/
function create_effect(type, fn) {
	var parent = active_effect;
	if (parent !== null && (parent.f & 8192) !== 0) type |= INERT;
	/** @type {Effect} */
	var effect = {
		ctx: component_context,
		deps: null,
		nodes: null,
		f: type | DIRTY | 512,
		first: null,
		fn,
		last: null,
		next: null,
		parent,
		b: parent && parent.b,
		prev: null,
		teardown: null,
		wv: 0,
		ac: null
	};
	current_batch?.register_created_effect(effect);
	/** @type {Effect | null} */
	var e = effect;
	if ((type & 4) !== 0) if (collected_effects !== null) collected_effects.push(effect);
	else Batch.ensure().schedule(effect);
	else if (fn !== null) {
		try {
			update_effect(effect);
		} catch (e) {
			destroy_effect(effect);
			throw e;
		}
		if (e.deps === null && e.teardown === null && e.nodes === null && e.first === e.last && (e.f & 524288) === 0) {
			e = e.first;
			if ((type & 16) !== 0 && (type & 65536) !== 0 && e !== null) e.f |= EFFECT_TRANSPARENT;
		}
	}
	if (e !== null) {
		e.parent = parent;
		if (parent !== null) push_effect(e, parent);
		if (active_reaction !== null && (active_reaction.f & 2) !== 0 && (type & 64) === 0) {
			var derived = active_reaction;
			(derived.effects ??= []).push(e);
		}
	}
	return effect;
}
/**
* Internal representation of `$effect.tracking()`
* @returns {boolean}
*/
function effect_tracking() {
	return active_reaction !== null && !untracking;
}
/**
* @param {() => void} fn
*/
function teardown(fn) {
	const effect = create_effect(8, null);
	set_signal_status(effect, CLEAN);
	effect.teardown = fn;
	return effect;
}
/**
* Internal representation of `$effect(...)`
* @param {() => void | (() => void)} fn
*/
function user_effect(fn) {
	validate_effect("$effect");
	var flags = active_effect.f;
	if (!active_reaction && (flags & 32) !== 0 && (flags & 32768) === 0) {
		var context = component_context;
		(context.e ??= []).push(fn);
	} else return create_user_effect(fn);
}
/**
* @param {() => void | (() => void)} fn
*/
function create_user_effect(fn) {
	return create_effect(4 | USER_EFFECT, fn);
}
/**
* An effect root whose children can transition out
* @param {() => void} fn
* @returns {(options?: { outro?: boolean }) => Promise<void>}
*/
function component_root(fn) {
	Batch.ensure();
	const effect = create_effect(64 | EFFECT_PRESERVED, fn);
	return (options = {}) => {
		return new Promise((fulfil) => {
			if (options.outro) pause_effect(effect, () => {
				destroy_effect(effect);
				fulfil(void 0);
			});
			else {
				destroy_effect(effect);
				fulfil(void 0);
			}
		});
	};
}
/**
* @param {() => void | (() => void)} fn
* @returns {Effect}
*/
function effect(fn) {
	return create_effect(4, fn);
}
/**
* @param {() => void | (() => void)} fn
* @returns {Effect}
*/
function async_effect(fn) {
	return create_effect(ASYNC | EFFECT_PRESERVED, fn);
}
/**
* @param {() => void | (() => void)} fn
* @returns {Effect}
*/
function render_effect(fn, flags = 0) {
	return create_effect(8 | flags, fn);
}
/**
* @param {(...expressions: any) => void | (() => void)} fn
* @param {Array<() => any>} sync
* @param {Array<() => Promise<any>>} async
* @param {Blocker[]} blockers
*/
function template_effect(fn, sync = [], async = [], blockers = []) {
	flatten(blockers, sync, async, (values) => {
		create_effect(8, () => fn(...values.map(get)));
	});
}
/**
* @param {(() => void)} fn
* @param {number} flags
*/
function block(fn, flags = 0) {
	return create_effect(16 | flags, fn);
}
/**
* @param {(() => void)} fn
* @param {number} flags
*/
function managed(fn, flags = 0) {
	return create_effect(MANAGED_EFFECT | flags, fn);
}
/**
* @param {(() => void)} fn
*/
function branch(fn) {
	return create_effect(32 | EFFECT_PRESERVED, fn);
}
/**
* @param {Effect} effect
*/
function execute_effect_teardown(effect) {
	var teardown = effect.teardown;
	if (teardown !== null) {
		const previously_destroying_effect = is_destroying_effect;
		const previous_reaction = active_reaction;
		set_is_destroying_effect(true);
		set_active_reaction(null);
		try {
			teardown.call(null);
		} finally {
			set_is_destroying_effect(previously_destroying_effect);
			set_active_reaction(previous_reaction);
		}
	}
}
/**
* @param {Effect} signal
* @param {boolean} remove_dom
* @returns {void}
*/
function destroy_effect_children(signal, remove_dom = false) {
	var effect = signal.first;
	signal.first = signal.last = null;
	while (effect !== null) {
		const controller = effect.ac;
		if (controller !== null) without_reactive_context(() => {
			controller.abort(STALE_REACTION);
		});
		var next = effect.next;
		if ((effect.f & 64) !== 0) effect.parent = null;
		else destroy_effect(effect, remove_dom);
		effect = next;
	}
}
/**
* @param {Effect} signal
* @returns {void}
*/
function destroy_block_effect_children(signal) {
	var effect = signal.first;
	while (effect !== null) {
		var next = effect.next;
		if ((effect.f & 32) === 0) destroy_effect(effect);
		effect = next;
	}
}
/**
* @param {Effect} effect
* @param {boolean} [remove_dom]
* @returns {void}
*/
function destroy_effect(effect, remove_dom = true) {
	var removed = false;
	if ((remove_dom || (effect.f & 262144) !== 0) && effect.nodes !== null && effect.nodes.end !== null) {
		remove_effect_dom(effect.nodes.start, effect.nodes.end);
		removed = true;
	}
	set_signal_status(effect, DESTROYING);
	destroy_effect_children(effect, remove_dom && !removed);
	remove_reactions(effect, 0);
	var transitions = effect.nodes && effect.nodes.t;
	if (transitions !== null) for (const transition of transitions) transition.stop();
	execute_effect_teardown(effect);
	effect.f ^= DESTROYING;
	effect.f |= DESTROYED;
	var parent = effect.parent;
	if (parent !== null && parent.first !== null) unlink_effect(effect);
	effect.next = effect.prev = effect.teardown = effect.ctx = effect.deps = effect.fn = effect.nodes = effect.ac = effect.b = null;
}
/**
*
* @param {TemplateNode | null} node
* @param {TemplateNode} end
*/
function remove_effect_dom(node, end) {
	while (node !== null) {
		/** @type {TemplateNode | null} */
		var next = node === end ? null : /* @__PURE__ */ get_next_sibling(node);
		node.remove();
		node = next;
	}
}
/**
* Detach an effect from the effect tree, freeing up memory and
* reducing the amount of work that happens on subsequent traversals
* @param {Effect} effect
*/
function unlink_effect(effect) {
	var parent = effect.parent;
	var prev = effect.prev;
	var next = effect.next;
	if (prev !== null) prev.next = next;
	if (next !== null) next.prev = prev;
	if (parent !== null) {
		if (parent.first === effect) parent.first = next;
		if (parent.last === effect) parent.last = prev;
	}
}
/**
* When a block effect is removed, we don't immediately destroy it or yank it
* out of the DOM, because it might have transitions. Instead, we 'pause' it.
* It stays around (in memory, and in the DOM) until outro transitions have
* completed, and if the state change is reversed then we _resume_ it.
* A paused effect does not update, and the DOM subtree becomes inert.
* @param {Effect} effect
* @param {() => void} [callback]
* @param {boolean} [destroy]
*/
function pause_effect(effect, callback, destroy = true) {
	/** @type {TransitionManager[]} */
	var transitions = [];
	pause_children(effect, transitions, true);
	var fn = () => {
		if (destroy) destroy_effect(effect);
		if (callback) callback();
	};
	var remaining = transitions.length;
	if (remaining > 0) {
		var check = () => --remaining || fn();
		for (var transition of transitions) transition.out(check);
	} else fn();
}
/**
* @param {Effect} effect
* @param {TransitionManager[]} transitions
* @param {boolean} local
*/
function pause_children(effect, transitions, local) {
	if ((effect.f & 8192) !== 0) return;
	effect.f ^= INERT;
	var t = effect.nodes && effect.nodes.t;
	if (t !== null) {
		for (const transition of t) if (transition.is_global || local) transitions.push(transition);
	}
	var child = effect.first;
	while (child !== null) {
		var sibling = child.next;
		if ((child.f & 64) === 0) {
			var transparent = (child.f & 65536) !== 0 || (child.f & 32) !== 0 && (effect.f & 16) !== 0;
			pause_children(child, transitions, transparent ? local : false);
		}
		child = sibling;
	}
}
/**
* The opposite of `pause_effect`. We call this if (for example)
* `x` becomes falsy then truthy: `{#if x}...{/if}`
* @param {Effect} effect
*/
function resume_effect(effect) {
	resume_children(effect, true);
}
/**
* @param {Effect} effect
* @param {boolean} local
*/
function resume_children(effect, local) {
	if ((effect.f & 8192) === 0) return;
	effect.f ^= INERT;
	if ((effect.f & 1024) === 0) {
		set_signal_status(effect, DIRTY);
		Batch.ensure().schedule(effect);
	}
	var child = effect.first;
	while (child !== null) {
		var sibling = child.next;
		var transparent = (child.f & 65536) !== 0 || (child.f & 32) !== 0;
		resume_children(child, transparent ? local : false);
		child = sibling;
	}
	var t = effect.nodes && effect.nodes.t;
	if (t !== null) {
		for (const transition of t) if (transition.is_global || local) transition.in();
	}
}
/**
* @param {Effect} effect
* @param {DocumentFragment} fragment
*/
function move_effect(effect, fragment) {
	if (!effect.nodes) return;
	/** @type {TemplateNode | null} */
	var node = effect.nodes.start;
	var end = effect.nodes.end;
	while (node !== null) {
		/** @type {TemplateNode | null} */
		var next = node === end ? null : /* @__PURE__ */ get_next_sibling(node);
		fragment.append(node);
		node = next;
	}
}
//#endregion
//#region node_modules/svelte/src/internal/client/legacy.js
/**
* @type {Set<Value> | null}
* @deprecated
*/
var captured_signals = null;
//#endregion
//#region node_modules/svelte/src/internal/client/runtime.js
/** @import { Derived, Effect, Reaction, Source, Value } from '#client' */
var is_updating_effect = false;
var is_destroying_effect = false;
/** @param {boolean} value */
function set_is_destroying_effect(value) {
	is_destroying_effect = value;
}
/** @type {null | Reaction} */
var active_reaction = null;
var untracking = false;
/** @param {null | Reaction} reaction */
function set_active_reaction(reaction) {
	active_reaction = reaction;
}
/** @type {null | Effect} */
var active_effect = null;
/** @param {null | Effect} effect */
function set_active_effect(effect) {
	active_effect = effect;
}
/**
* When sources are created within a reaction, reading and writing
* them within that reaction should not cause a re-run
* @type {null | Source[]}
*/
var current_sources = null;
/** @param {Value} value */
function push_reaction_value(value) {
	if (active_reaction !== null && (!async_mode_flag || (active_reaction.f & 2) !== 0)) if (current_sources === null) current_sources = [value];
	else current_sources.push(value);
}
/**
* The dependencies of the reaction that is currently being executed. In many cases,
* the dependencies are unchanged between runs, and so this will be `null` unless
* and until a new dependency is accessed — we track this via `skipped_deps`
* @type {null | Value[]}
*/
var new_deps = null;
var skipped_deps = 0;
/**
* Tracks writes that the effect it's executed in doesn't listen to yet,
* so that the dependency can be added to the effect later on if it then reads it
* @type {null | Source[]}
*/
var untracked_writes = null;
/** @param {null | Source[]} value */
function set_untracked_writes(value) {
	untracked_writes = value;
}
/**
* @type {number} Used by sources and deriveds for handling updates.
* Version starts from 1 so that unowned deriveds differentiate between a created effect and a run one for tracing
**/
var write_version = 1;
/** @type {number} Used to version each read of a source of derived to avoid duplicating depedencies inside a reaction */
var read_version = 0;
var update_version = read_version;
/** @param {number} value */
function set_update_version(value) {
	update_version = value;
}
function increment_write_version() {
	return ++write_version;
}
/**
* Determines whether a derived or effect is dirty.
* If it is MAYBE_DIRTY, will set the status to CLEAN
* @param {Reaction} reaction
* @returns {boolean}
*/
function is_dirty(reaction) {
	var flags = reaction.f;
	if ((flags & 2048) !== 0) return true;
	if (flags & 2) reaction.f &= ~WAS_MARKED;
	if ((flags & 4096) !== 0) {
		var dependencies = reaction.deps;
		var length = dependencies.length;
		for (var i = 0; i < length; i++) {
			var dependency = dependencies[i];
			if (is_dirty(dependency)) update_derived(dependency);
			if (dependency.wv > reaction.wv) return true;
		}
		if ((flags & 512) !== 0 && batch_values === null) set_signal_status(reaction, CLEAN);
	}
	return false;
}
/**
* @param {Value} signal
* @param {Effect} effect
* @param {boolean} [root]
*/
function schedule_possible_effect_self_invalidation(signal, effect, root = true) {
	var reactions = signal.reactions;
	if (reactions === null) return;
	if (!async_mode_flag && current_sources !== null && includes.call(current_sources, signal)) return;
	for (var i = 0; i < reactions.length; i++) {
		var reaction = reactions[i];
		if ((reaction.f & 2) !== 0) schedule_possible_effect_self_invalidation(reaction, effect, false);
		else if (effect === reaction) {
			if (root) set_signal_status(reaction, DIRTY);
			else if ((reaction.f & 1024) !== 0) set_signal_status(reaction, MAYBE_DIRTY);
			schedule_effect(reaction);
		}
	}
}
/** @param {Reaction} reaction */
function update_reaction(reaction) {
	var previous_deps = new_deps;
	var previous_skipped_deps = skipped_deps;
	var previous_untracked_writes = untracked_writes;
	var previous_reaction = active_reaction;
	var previous_sources = current_sources;
	var previous_component_context = component_context;
	var previous_untracking = untracking;
	var previous_update_version = update_version;
	var flags = reaction.f;
	new_deps = null;
	skipped_deps = 0;
	untracked_writes = null;
	active_reaction = (flags & 96) === 0 ? reaction : null;
	current_sources = null;
	set_component_context(reaction.ctx);
	untracking = false;
	update_version = ++read_version;
	if (reaction.ac !== null) {
		without_reactive_context(() => {
			/** @type {AbortController} */ reaction.ac.abort(STALE_REACTION);
		});
		reaction.ac = null;
	}
	try {
		reaction.f |= REACTION_IS_UPDATING;
		var fn = reaction.fn;
		var result = fn();
		reaction.f |= REACTION_RAN;
		var deps = reaction.deps;
		var is_fork = current_batch?.is_fork;
		if (new_deps !== null) {
			var i;
			if (!is_fork) remove_reactions(reaction, skipped_deps);
			if (deps !== null && skipped_deps > 0) {
				deps.length = skipped_deps + new_deps.length;
				for (i = 0; i < new_deps.length; i++) deps[skipped_deps + i] = new_deps[i];
			} else reaction.deps = deps = new_deps;
			if (effect_tracking() && (reaction.f & 512) !== 0) for (i = skipped_deps; i < deps.length; i++) (deps[i].reactions ??= []).push(reaction);
		} else if (!is_fork && deps !== null && skipped_deps < deps.length) {
			remove_reactions(reaction, skipped_deps);
			deps.length = skipped_deps;
		}
		if (is_runes() && untracked_writes !== null && !untracking && deps !== null && (reaction.f & 6146) === 0) for (i = 0; i < untracked_writes.length; i++) schedule_possible_effect_self_invalidation(untracked_writes[i], reaction);
		if (previous_reaction !== null && previous_reaction !== reaction) {
			read_version++;
			if (previous_reaction.deps !== null) for (let i = 0; i < previous_skipped_deps; i += 1) previous_reaction.deps[i].rv = read_version;
			if (previous_deps !== null) for (const dep of previous_deps) dep.rv = read_version;
			if (untracked_writes !== null) if (previous_untracked_writes === null) previous_untracked_writes = untracked_writes;
			else previous_untracked_writes.push(...untracked_writes);
		}
		if ((reaction.f & 8388608) !== 0) reaction.f ^= ERROR_VALUE;
		return result;
	} catch (error) {
		return handle_error(error);
	} finally {
		reaction.f ^= REACTION_IS_UPDATING;
		new_deps = previous_deps;
		skipped_deps = previous_skipped_deps;
		untracked_writes = previous_untracked_writes;
		active_reaction = previous_reaction;
		current_sources = previous_sources;
		set_component_context(previous_component_context);
		untracking = previous_untracking;
		update_version = previous_update_version;
	}
}
/**
* @template V
* @param {Reaction} signal
* @param {Value<V>} dependency
* @returns {void}
*/
function remove_reaction(signal, dependency) {
	let reactions = dependency.reactions;
	if (reactions !== null) {
		var index = index_of.call(reactions, signal);
		if (index !== -1) {
			var new_length = reactions.length - 1;
			if (new_length === 0) reactions = dependency.reactions = null;
			else {
				reactions[index] = reactions[new_length];
				reactions.pop();
			}
		}
	}
	if (reactions === null && (dependency.f & 2) !== 0 && (new_deps === null || !includes.call(new_deps, dependency))) {
		var derived = dependency;
		if ((derived.f & 512) !== 0) {
			derived.f ^= 512;
			derived.f &= ~WAS_MARKED;
		}
		if (derived.v !== UNINITIALIZED) update_derived_status(derived);
		freeze_derived_effects(derived);
		remove_reactions(derived, 0);
	}
}
/**
* @param {Reaction} signal
* @param {number} start_index
* @returns {void}
*/
function remove_reactions(signal, start_index) {
	var dependencies = signal.deps;
	if (dependencies === null) return;
	for (var i = start_index; i < dependencies.length; i++) remove_reaction(signal, dependencies[i]);
}
/**
* @param {Effect} effect
* @returns {void}
*/
function update_effect(effect) {
	var flags = effect.f;
	if ((flags & 16384) !== 0) return;
	set_signal_status(effect, CLEAN);
	var previous_effect = active_effect;
	var was_updating_effect = is_updating_effect;
	active_effect = effect;
	is_updating_effect = true;
	try {
		if ((flags & 16777232) !== 0) destroy_block_effect_children(effect);
		else destroy_effect_children(effect);
		execute_effect_teardown(effect);
		var teardown = update_reaction(effect);
		effect.teardown = typeof teardown === "function" ? teardown : null;
		effect.wv = write_version;
	} finally {
		is_updating_effect = was_updating_effect;
		active_effect = previous_effect;
	}
}
/**
* Returns a promise that resolves once any pending state changes have been applied.
* @returns {Promise<void>}
*/
async function tick() {
	if (async_mode_flag) return new Promise((f) => {
		requestAnimationFrame(() => f());
		setTimeout(() => f());
	});
	await Promise.resolve();
	flushSync();
}
/**
* @template V
* @param {Value<V>} signal
* @returns {V}
*/
function get(signal) {
	var is_derived = (signal.f & 2) !== 0;
	captured_signals?.add(signal);
	if (active_reaction !== null && !untracking) {
		if (!(active_effect !== null && (active_effect.f & 16384) !== 0) && (current_sources === null || !includes.call(current_sources, signal))) {
			var deps = active_reaction.deps;
			if ((active_reaction.f & 2097152) !== 0) {
				if (signal.rv < read_version) {
					signal.rv = read_version;
					if (new_deps === null && deps !== null && deps[skipped_deps] === signal) skipped_deps++;
					else if (new_deps === null) new_deps = [signal];
					else new_deps.push(signal);
				}
			} else {
				active_reaction.deps ??= [];
				if (!includes.call(active_reaction.deps, signal)) active_reaction.deps.push(signal);
				var reactions = signal.reactions;
				if (reactions === null) signal.reactions = [active_reaction];
				else if (!includes.call(reactions, active_reaction)) reactions.push(active_reaction);
			}
		}
	}
	if (is_destroying_effect && old_values.has(signal)) return old_values.get(signal);
	if (is_derived) {
		var derived = signal;
		if (is_destroying_effect) {
			var value = derived.v;
			if ((derived.f & 1024) === 0 && derived.reactions !== null || depends_on_old_values(derived)) value = execute_derived(derived);
			old_values.set(derived, value);
			return value;
		}
		var should_connect = (derived.f & 512) === 0 && !untracking && active_reaction !== null && (is_updating_effect || (active_reaction.f & 512) !== 0);
		var is_new = (derived.f & REACTION_RAN) === 0;
		if (is_dirty(derived)) {
			if (should_connect) derived.f |= 512;
			update_derived(derived);
		}
		if (should_connect && !is_new) {
			unfreeze_derived_effects(derived);
			reconnect(derived);
		}
	}
	if (batch_values?.has(signal)) return batch_values.get(signal);
	if ((signal.f & 8388608) !== 0) throw signal.v;
	return signal.v;
}
/**
* (Re)connect a disconnected derived, so that it is notified
* of changes in `mark_reactions`
* @param {Derived} derived
*/
function reconnect(derived) {
	derived.f |= 512;
	if (derived.deps === null) return;
	for (const dep of derived.deps) {
		(dep.reactions ??= []).push(derived);
		if ((dep.f & 2) !== 0 && (dep.f & 512) === 0) {
			unfreeze_derived_effects(dep);
			reconnect(dep);
		}
	}
}
/** @param {Derived} derived */
function depends_on_old_values(derived) {
	if (derived.v === UNINITIALIZED) return true;
	if (derived.deps === null) return false;
	for (const dep of derived.deps) {
		if (old_values.has(dep)) return true;
		if ((dep.f & 2) !== 0 && depends_on_old_values(dep)) return true;
	}
	return false;
}
/**
* When used inside a [`$derived`](https://svelte.dev/docs/svelte/$derived) or [`$effect`](https://svelte.dev/docs/svelte/$effect),
* any state read inside `fn` will not be treated as a dependency.
*
* ```ts
* $effect(() => {
*   // this will run when `data` changes, but not when `time` changes
*   save(data, {
*     timestamp: untrack(() => time)
*   });
* });
* ```
* @template T
* @param {() => T} fn
* @returns {T}
*/
function untrack(fn) {
	var previous_untracking = untracking;
	try {
		untracking = true;
		return fn();
	} finally {
		untracking = previous_untracking;
	}
}
/**
* Possibly traverse an object and read all its properties so that they're all reactive in case this is `$state`.
* Does only check first level of an object for performance reasons (heuristic should be good for 99% of all cases).
* @param {any} value
* @returns {void}
*/
function deep_read_state(value) {
	if (typeof value !== "object" || !value || value instanceof EventTarget) return;
	if (STATE_SYMBOL in value) deep_read(value);
	else if (!Array.isArray(value)) for (let key in value) {
		const prop = value[key];
		if (typeof prop === "object" && prop && STATE_SYMBOL in prop) deep_read(prop);
	}
}
/**
* Deeply traverse an object and read all its properties
* so that they're all reactive in case this is `$state`
* @param {any} value
* @param {Set<any>} visited
* @returns {void}
*/
function deep_read(value, visited = /* @__PURE__ */ new Set()) {
	if (typeof value === "object" && value !== null && !(value instanceof EventTarget) && !visited.has(value)) {
		visited.add(value);
		if (value instanceof Date) value.getTime();
		for (let key in value) try {
			deep_read(value[key], visited);
		} catch (e) {}
		const proto = get_prototype_of(value);
		if (proto !== Object.prototype && proto !== Array.prototype && proto !== Map.prototype && proto !== Set.prototype && proto !== Date.prototype) {
			const descriptors = get_descriptors(proto);
			for (let key in descriptors) {
				const get = descriptors[key].get;
				if (get) try {
					get.call(value);
				} catch (e) {}
			}
		}
	}
}
/**
* @param {string} name
*/
function is_capture_event(name) {
	return name.endsWith("capture") && name !== "gotpointercapture" && name !== "lostpointercapture";
}
/** List of Element events that will be delegated */
var DELEGATED_EVENTS = [
	"beforeinput",
	"click",
	"change",
	"dblclick",
	"contextmenu",
	"focusin",
	"focusout",
	"input",
	"keydown",
	"keyup",
	"mousedown",
	"mousemove",
	"mouseout",
	"mouseover",
	"mouseup",
	"pointerdown",
	"pointermove",
	"pointerout",
	"pointerover",
	"pointerup",
	"touchend",
	"touchmove",
	"touchstart"
];
/**
* Returns `true` if `event_name` is a delegated event
* @param {string} event_name
*/
function can_delegate_event(event_name) {
	return DELEGATED_EVENTS.includes(event_name);
}
/**
* Attributes that are boolean, i.e. they are present or not present.
*/
var DOM_BOOLEAN_ATTRIBUTES = [
	"allowfullscreen",
	"async",
	"autofocus",
	"autoplay",
	"checked",
	"controls",
	"default",
	"disabled",
	"formnovalidate",
	"indeterminate",
	"inert",
	"ismap",
	"loop",
	"multiple",
	"muted",
	"nomodule",
	"novalidate",
	"open",
	"playsinline",
	"readonly",
	"required",
	"reversed",
	"seamless",
	"selected",
	"webkitdirectory",
	"defer",
	"disablepictureinpicture",
	"disableremoteplayback"
];
/**
* @type {Record<string, string>}
* List of attribute names that should be aliased to their property names
* because they behave differently between setting them as an attribute and
* setting them as a property.
*/
var ATTRIBUTE_ALIASES = {
	formnovalidate: "formNoValidate",
	ismap: "isMap",
	nomodule: "noModule",
	playsinline: "playsInline",
	readonly: "readOnly",
	defaultvalue: "defaultValue",
	defaultchecked: "defaultChecked",
	srcobject: "srcObject",
	novalidate: "noValidate",
	allowfullscreen: "allowFullscreen",
	disablepictureinpicture: "disablePictureInPicture",
	disableremoteplayback: "disableRemotePlayback"
};
/**
* @param {string} name
*/
function normalize_attribute(name) {
	name = name.toLowerCase();
	return ATTRIBUTE_ALIASES[name] ?? name;
}
[...DOM_BOOLEAN_ATTRIBUTES];
/**
* Subset of delegated events which should be passive by default.
* These two are already passive via browser defaults on window, document and body.
* But since
* - we're delegating them
* - they happen often
* - they apply to mobile which is generally less performant
* we're marking them as passive by default for other elements, too.
*/
var PASSIVE_EVENTS = ["touchstart", "touchmove"];
/**
* Returns `true` if `name` is a passive event
* @param {string} name
*/
function is_passive_event(name) {
	return PASSIVE_EVENTS.includes(name);
}
/** List of elements that require raw contents and should not have SSR comments put in them */
var RAW_TEXT_ELEMENTS = [
	"textarea",
	"script",
	"style",
	"title"
];
/** @param {string} name */
function is_raw_text_element(name) {
	return RAW_TEXT_ELEMENTS.includes(name);
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/elements/events.js
/**
* Used on elements, as a map of event type -> event handler,
* and on events themselves to track which element handled an event
*/
var event_symbol = Symbol("events");
/** @type {Set<string>} */
var all_registered_events = /* @__PURE__ */ new Set();
/** @type {Set<(events: Array<string>) => void>} */
var root_event_handles = /* @__PURE__ */ new Set();
/**
* @param {string} event_name
* @param {EventTarget} dom
* @param {EventListener} [handler]
* @param {AddEventListenerOptions} [options]
*/
function create_event(event_name, dom, handler, options = {}) {
	/**
	* @this {EventTarget}
	*/
	function target_handler(event) {
		if (!options.capture) handle_event_propagation.call(dom, event);
		if (!event.cancelBubble) return without_reactive_context(() => {
			return handler?.call(this, event);
		});
	}
	if (event_name.startsWith("pointer") || event_name.startsWith("touch") || event_name === "wheel") queue_micro_task(() => {
		dom.addEventListener(event_name, target_handler, options);
	});
	else dom.addEventListener(event_name, target_handler, options);
	return target_handler;
}
/**
* @param {string} event_name
* @param {Element} dom
* @param {EventListener} [handler]
* @param {boolean} [capture]
* @param {boolean} [passive]
* @returns {void}
*/
function event(event_name, dom, handler, capture, passive) {
	var options = {
		capture,
		passive
	};
	var target_handler = create_event(event_name, dom, handler, options);
	if (dom === document.body || dom === window || dom === document || dom instanceof HTMLMediaElement) teardown(() => {
		dom.removeEventListener(event_name, target_handler, options);
	});
}
/**
* @param {string} event_name
* @param {Element} element
* @param {EventListener} [handler]
* @returns {void}
*/
function delegated(event_name, element, handler) {
	(element[event_symbol] ??= {})[event_name] = handler;
}
/**
* @param {Array<string>} events
* @returns {void}
*/
function delegate(events) {
	for (var i = 0; i < events.length; i++) all_registered_events.add(events[i]);
	for (var fn of root_event_handles) fn(events);
}
var last_propagated_event = null;
/**
* @this {EventTarget}
* @param {Event} event
* @returns {void}
*/
function handle_event_propagation(event) {
	var handler_element = this;
	var owner_document = handler_element.ownerDocument;
	var event_name = event.type;
	var path = event.composedPath?.() || [];
	var current_target = path[0] || event.target;
	last_propagated_event = event;
	var path_idx = 0;
	var handled_at = last_propagated_event === event && event[event_symbol];
	if (handled_at) {
		var at_idx = path.indexOf(handled_at);
		if (at_idx !== -1 && (handler_element === document || handler_element === window)) {
			event[event_symbol] = handler_element;
			return;
		}
		var handler_idx = path.indexOf(handler_element);
		if (handler_idx === -1) return;
		if (at_idx <= handler_idx) path_idx = at_idx;
	}
	current_target = path[path_idx] || event.target;
	if (current_target === handler_element) return;
	define_property(event, "currentTarget", {
		configurable: true,
		get() {
			return current_target || owner_document;
		}
	});
	var previous_reaction = active_reaction;
	var previous_effect = active_effect;
	set_active_reaction(null);
	set_active_effect(null);
	try {
		/**
		* @type {unknown}
		*/
		var throw_error;
		/**
		* @type {unknown[]}
		*/
		var other_errors = [];
		while (current_target !== null) {
			/** @type {null | Element} */
			var parent_element = current_target.assignedSlot || current_target.parentNode || current_target.host || null;
			try {
				var delegated = current_target[event_symbol]?.[event_name];
				if (delegated != null && (!current_target.disabled || event.target === current_target)) delegated.call(current_target, event);
			} catch (error) {
				if (throw_error) other_errors.push(error);
				else throw_error = error;
			}
			if (event.cancelBubble || parent_element === handler_element || parent_element === null) break;
			current_target = parent_element;
		}
		if (throw_error) {
			for (let error of other_errors) queueMicrotask(() => {
				throw error;
			});
			throw throw_error;
		}
	} finally {
		event[event_symbol] = handler_element;
		delete event.currentTarget;
		set_active_reaction(previous_reaction);
		set_active_effect(previous_effect);
	}
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/reconciler.js
var policy = globalThis?.window?.trustedTypes && /* @__PURE__ */ globalThis.window.trustedTypes.createPolicy("svelte-trusted-html", { 
/** @param {string} html */
createHTML: (html) => {
	return html;
} });
/** @param {string} html */
function create_trusted_html(html) {
	return policy?.createHTML(html) ?? html;
}
/**
* @param {string} html
*/
function create_fragment_from_html(html) {
	var elem = create_element("template");
	elem.innerHTML = create_trusted_html(html.replaceAll("<!>", "<!---->"));
	return elem.content;
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/template.js
/** @import { Effect, EffectNodes, TemplateNode } from '#client' */
/** @import { TemplateStructure } from './types' */
/**
* @param {TemplateNode} start
* @param {TemplateNode | null} end
*/
function assign_nodes(start, end) {
	var effect = active_effect;
	if (effect.nodes === null) effect.nodes = {
		start,
		end,
		a: null,
		t: null
	};
}
/**
* @param {string} content
* @param {number} flags
* @returns {() => Node | Node[]}
*/
/* @__NO_SIDE_EFFECTS__ */
function from_html(content, flags) {
	var is_fragment = (flags & 1) !== 0;
	var use_import_node = (flags & 2) !== 0;
	/** @type {Node} */
	var node;
	/**
	* Whether or not the first item is a text/element node. If not, we need to
	* create an additional comment node to act as `effect.nodes.start`
	*/
	var has_start = !content.startsWith("<!>");
	return () => {
		if (hydrating) {
			assign_nodes(hydrate_node, null);
			return hydrate_node;
		}
		if (node === void 0) {
			node = create_fragment_from_html(has_start ? content : "<!>" + content);
			if (!is_fragment) node = /* @__PURE__ */ get_first_child(node);
		}
		var clone = use_import_node || is_firefox ? document.importNode(node, true) : node.cloneNode(true);
		if (is_fragment) {
			var start = /* @__PURE__ */ get_first_child(clone);
			var end = clone.lastChild;
			assign_nodes(start, end);
		} else assign_nodes(clone, clone);
		return clone;
	};
}
/**
* @param {string} content
* @param {number} flags
* @param {'svg' | 'math'} ns
* @returns {() => Node | Node[]}
*/
/* @__NO_SIDE_EFFECTS__ */
function from_namespace(content, flags, ns = "svg") {
	/**
	* Whether or not the first item is a text/element node. If not, we need to
	* create an additional comment node to act as `effect.nodes.start`
	*/
	var has_start = !content.startsWith("<!>");
	var is_fragment = (flags & 1) !== 0;
	var wrapped = `<${ns}>${has_start ? content : "<!>" + content}</${ns}>`;
	/** @type {Element | DocumentFragment} */
	var node;
	return () => {
		if (hydrating) {
			assign_nodes(hydrate_node, null);
			return hydrate_node;
		}
		if (!node) {
			var root = /* @__PURE__ */ get_first_child(create_fragment_from_html(wrapped));
			if (is_fragment) {
				node = document.createDocumentFragment();
				while (/* @__PURE__ */ get_first_child(root)) node.appendChild(/* @__PURE__ */ get_first_child(root));
			} else node = /* @__PURE__ */ get_first_child(root);
		}
		var clone = node.cloneNode(true);
		if (is_fragment) {
			var start = /* @__PURE__ */ get_first_child(clone);
			var end = clone.lastChild;
			assign_nodes(start, end);
		} else assign_nodes(clone, clone);
		return clone;
	};
}
/**
* @param {string} content
* @param {number} flags
*/
/* @__NO_SIDE_EFFECTS__ */
function from_svg(content, flags) {
	return /* @__PURE__ */ from_namespace(content, flags, "svg");
}
/**
* Don't mark this as side-effect-free, hydration needs to walk all nodes
* @param {any} value
*/
function text(value = "") {
	if (!hydrating) {
		var t = create_text(value + "");
		assign_nodes(t, t);
		return t;
	}
	var node = hydrate_node;
	if (node.nodeType !== 3) {
		node.before(node = create_text());
		set_hydrate_node(node);
	} else merge_text_nodes(node);
	assign_nodes(node, node);
	return node;
}
/**
* @returns {TemplateNode | DocumentFragment}
*/
function comment() {
	if (hydrating) {
		assign_nodes(hydrate_node, null);
		return hydrate_node;
	}
	var frag = document.createDocumentFragment();
	var start = document.createComment("");
	var anchor = create_text();
	frag.append(start, anchor);
	assign_nodes(start, anchor);
	return frag;
}
/**
* Assign the created (or in hydration mode, traversed) dom elements to the current block
* and insert the elements into the dom (in client mode).
* @param {Text | Comment | Element} anchor
* @param {DocumentFragment | Element} dom
*/
function append(anchor, dom) {
	if (hydrating) {
		var effect = active_effect;
		if ((effect.f & 32768) === 0 || effect.nodes.end === null) effect.nodes.end = hydrate_node;
		hydrate_next();
		return;
	}
	if (anchor === null) return;
	anchor.before(dom);
}
//#endregion
//#region node_modules/svelte/src/internal/client/render.js
/** @import { ComponentContext, Effect, EffectNodes, TemplateNode } from '#client' */
/** @import { Component, ComponentType, SvelteComponent, MountOptions } from '../../index.js' */
/**
* This is normally true — block effects should run their intro transitions —
* but is false during hydration (unless `options.intro` is `true`) and
* when creating the children of a `<svelte:element>` that just changed tag
*/
var should_intro = true;
/** @param {boolean} value */
function set_should_intro(value) {
	should_intro = value;
}
/**
* @param {Element} text
* @param {string} value
* @returns {void}
*/
function set_text(text, value) {
	var str = value == null ? "" : typeof value === "object" ? `${value}` : value;
	if (str !== (text[TEXT_CACHE] ??= text.nodeValue)) {
		/** @type {any} */ text[TEXT_CACHE] = str;
		text.nodeValue = `${str}`;
	}
}
/**
* Mounts a component to the given target and returns the exports and potentially the props (if compiled with `accessors: true`) of the component.
* Transitions will play during the initial render unless the `intro` option is set to `false`.
*
* @template {Record<string, any>} Props
* @template {Record<string, any>} Exports
* @param {ComponentType<SvelteComponent<Props>> | Component<Props, Exports, any>} component
* @param {MountOptions<Props>} options
* @returns {Exports}
*/
function mount(component, options) {
	return _mount(component, options);
}
/** @type {Map<EventTarget, Map<string, number>>} */
var listeners = /* @__PURE__ */ new Map();
/**
* @template {Record<string, any>} Exports
* @param {ComponentType<SvelteComponent<any>> | Component<any>} Component
* @param {MountOptions} options
* @returns {Exports}
*/
function _mount(Component, { target, anchor, props = {}, events, context, intro = true, transformError }) {
	init_operations();
	/** @type {Exports} */
	var component = void 0;
	var unmount = component_root(() => {
		var anchor_node = anchor ?? target.appendChild(create_text());
		boundary(anchor_node, { pending: () => {} }, (anchor_node) => {
			push({});
			var ctx = component_context;
			if (context) ctx.c = context;
			if (events)
 /** @type {any} */ props.$$events = events;
			if (hydrating) assign_nodes(anchor_node, null);
			should_intro = intro;
			component = Component(anchor_node, props) || {};
			should_intro = true;
			if (hydrating) {
				/** @type {Effect & { nodes: EffectNodes }} */ active_effect.nodes.end = hydrate_node;
				if (hydrate_node === null || hydrate_node.nodeType !== 8 || hydrate_node.data !== "]") {
					hydration_mismatch();
					throw HYDRATION_ERROR;
				}
			}
			pop();
		}, transformError);
		/** @type {Set<string>} */
		var registered_events = /* @__PURE__ */ new Set();
		/** @param {Array<string>} events */
		var event_handle = (events) => {
			for (var i = 0; i < events.length; i++) {
				var event_name = events[i];
				if (registered_events.has(event_name)) continue;
				registered_events.add(event_name);
				var passive = is_passive_event(event_name);
				for (const node of [target, document]) {
					var counts = listeners.get(node);
					if (counts === void 0) {
						counts = /* @__PURE__ */ new Map();
						listeners.set(node, counts);
					}
					var count = counts.get(event_name);
					if (count === void 0) {
						node.addEventListener(event_name, handle_event_propagation, { passive });
						counts.set(event_name, 1);
					} else counts.set(event_name, count + 1);
				}
			}
		};
		event_handle(array_from(all_registered_events));
		root_event_handles.add(event_handle);
		return () => {
			for (var event_name of registered_events) for (const node of [target, document]) {
				var counts = listeners.get(node);
				var count = counts.get(event_name);
				if (--count == 0) {
					node.removeEventListener(event_name, handle_event_propagation);
					counts.delete(event_name);
					if (counts.size === 0) listeners.delete(node);
				} else counts.set(event_name, count);
			}
			root_event_handles.delete(event_handle);
			if (anchor_node !== anchor) anchor_node.parentNode?.removeChild(anchor_node);
		};
	});
	mounted_components.set(component, unmount);
	return component;
}
/**
* References of the components that were mounted or hydrated.
* Uses a `WeakMap` to avoid memory leaks.
*/
var mounted_components = /* @__PURE__ */ new WeakMap();
//#endregion
//#region node_modules/svelte/src/internal/client/dom/blocks/branches.js
/** @import { Effect, TemplateNode } from '#client' */
/**
* @typedef {{ effect: Effect, fragment: DocumentFragment }} Branch
*/
/**
* @template Key
*/
var BranchManager = class {
	/** @type {TemplateNode} */
	anchor;
	/** @type {Map<Batch, Key>} */
	#batches = /* @__PURE__ */ new Map();
	/**
	* Map of keys to effects that are currently rendered in the DOM.
	* These effects are visible and actively part of the document tree.
	* Example:
	* ```
	* {#if condition}
	* 	foo
	* {:else}
	* 	bar
	* {/if}
	* ```
	* Can result in the entries `true->Effect` and `false->Effect`
	* @type {Map<Key, Effect>}
	*/
	#onscreen = /* @__PURE__ */ new Map();
	/**
	* Similar to #onscreen with respect to the keys, but contains branches that are not yet
	* in the DOM, because their insertion is deferred.
	* @type {Map<Key, Branch>}
	*/
	#offscreen = /* @__PURE__ */ new Map();
	/**
	* Keys of effects that are currently outroing
	* @type {Set<Key>}
	*/
	#outroing = /* @__PURE__ */ new Set();
	/**
	* Whether to pause (i.e. outro) on change, or destroy immediately.
	* This is necessary for `<svelte:element>`
	*/
	#transition = true;
	/**
	* @param {TemplateNode} anchor
	* @param {boolean} transition
	*/
	constructor(anchor, transition = true) {
		this.anchor = anchor;
		this.#transition = transition;
	}
	/**
	* @param {Batch} batch
	*/
	#commit = (batch) => {
		if (!this.#batches.has(batch)) return;
		var key = this.#batches.get(batch);
		var onscreen = this.#onscreen.get(key);
		if (onscreen) {
			resume_effect(onscreen);
			this.#outroing.delete(key);
		} else {
			var offscreen = this.#offscreen.get(key);
			if (offscreen) {
				this.#onscreen.set(key, offscreen.effect);
				this.#offscreen.delete(key);
				/** @type {TemplateNode} */ offscreen.fragment.lastChild.remove();
				this.anchor.before(offscreen.fragment);
				onscreen = offscreen.effect;
			}
		}
		for (const [b, k] of this.#batches) {
			this.#batches.delete(b);
			if (b === batch) break;
			const offscreen = this.#offscreen.get(k);
			if (offscreen) {
				destroy_effect(offscreen.effect);
				this.#offscreen.delete(k);
			}
		}
		for (const [k, effect] of this.#onscreen) {
			if (k === key || this.#outroing.has(k)) continue;
			const on_destroy = () => {
				if (Array.from(this.#batches.values()).includes(k)) {
					var fragment = document.createDocumentFragment();
					move_effect(effect, fragment);
					fragment.append(create_text());
					this.#offscreen.set(k, {
						effect,
						fragment
					});
				} else destroy_effect(effect);
				this.#outroing.delete(k);
				this.#onscreen.delete(k);
			};
			if (this.#transition || !onscreen) {
				this.#outroing.add(k);
				pause_effect(effect, on_destroy, false);
			} else on_destroy();
		}
	};
	/**
	* @param {Batch} batch
	*/
	#discard = (batch) => {
		this.#batches.delete(batch);
		const keys = Array.from(this.#batches.values());
		for (const [k, branch] of this.#offscreen) if (!keys.includes(k)) {
			destroy_effect(branch.effect);
			this.#offscreen.delete(k);
		}
	};
	/**
	*
	* @param {any} key
	* @param {null | ((target: TemplateNode) => void)} fn
	*/
	ensure(key, fn) {
		var batch = current_batch;
		var defer = should_defer_append();
		if (fn && !this.#onscreen.has(key) && !this.#offscreen.has(key)) if (defer) {
			var fragment = document.createDocumentFragment();
			var target = create_text();
			fragment.append(target);
			this.#offscreen.set(key, {
				effect: branch(() => fn(target)),
				fragment
			});
		} else this.#onscreen.set(key, branch(() => fn(this.anchor)));
		this.#batches.set(batch, key);
		if (defer) {
			for (const [k, effect] of this.#onscreen) if (k === key) batch.unskip_effect(effect);
			else batch.skip_effect(effect);
			for (const [k, branch] of this.#offscreen) if (k === key) batch.unskip_effect(branch.effect);
			else batch.skip_effect(branch.effect);
			batch.oncommit(this.#commit);
			batch.ondiscard(this.#discard);
		} else {
			if (hydrating) this.anchor = hydrate_node;
			this.#commit(batch);
		}
	}
};
//#endregion
//#region node_modules/svelte/src/internal/client/dom/blocks/if.js
/** @import { TemplateNode } from '#client' */
/**
* @param {TemplateNode} node
* @param {(branch: (fn: (anchor: Node) => void, key?: number | false) => void) => void} fn
* @param {boolean} [elseif] True if this is an `{:else if ...}` block rather than an `{#if ...}`, as that affects which transitions are considered 'local'
* @returns {void}
*/
function if_block(node, fn, elseif = false) {
	/** @type {TemplateNode | undefined} */
	var marker;
	if (hydrating) {
		marker = hydrate_node;
		hydrate_next();
	}
	var branches = new BranchManager(node);
	var flags = elseif ? EFFECT_TRANSPARENT : 0;
	/**
	* @param {number | false} key
	* @param {null | ((anchor: Node) => void)} fn
	*/
	function update_branch(key, fn) {
		if (hydrating) {
			var data = read_hydration_instruction(marker);
			if (key !== parseInt(data.substring(1))) {
				var anchor = skip_nodes();
				set_hydrate_node(anchor);
				branches.anchor = anchor;
				set_hydrating(false);
				branches.ensure(key, fn);
				set_hydrating(true);
				return;
			}
		}
		branches.ensure(key, fn);
	}
	block(() => {
		var has_branch = false;
		fn((fn, key = 0) => {
			has_branch = true;
			update_branch(key, fn);
		});
		if (!has_branch) update_branch(-1, null);
	}, flags);
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/blocks/each.js
/** @import { EachItem, EachOutroGroup, EachState, Effect, EffectNodes, MaybeSource, Source, TemplateNode, TransitionManager, Value } from '#client' */
/** @import { Batch } from '../../reactivity/batch.js'; */
/**
* @param {any} _
* @param {number} i
*/
function index(_, i) {
	return i;
}
/**
* Pause multiple effects simultaneously, and coordinate their
* subsequent destruction. Used in each blocks
* @param {EachState} state
* @param {Effect[]} to_destroy
* @param {null | Node} controlled_anchor
*/
function pause_effects(state, to_destroy, controlled_anchor) {
	/** @type {TransitionManager[]} */
	var transitions = [];
	var length = to_destroy.length;
	/** @type {EachOutroGroup} */
	var group;
	var remaining = to_destroy.length;
	for (var i = 0; i < length; i++) {
		let effect = to_destroy[i];
		pause_effect(effect, () => {
			if (group) {
				group.pending.delete(effect);
				group.done.add(effect);
				if (group.pending.size === 0) {
					var groups = state.outrogroups;
					destroy_effects(state, array_from(group.done));
					groups.delete(group);
					if (groups.size === 0) state.outrogroups = null;
				}
			} else remaining -= 1;
		}, false);
	}
	if (remaining === 0) {
		var fast_path = transitions.length === 0 && controlled_anchor !== null;
		if (fast_path) {
			var anchor = controlled_anchor;
			var parent_node = anchor.parentNode;
			clear_text_content(parent_node);
			parent_node.append(anchor);
			state.items.clear();
		}
		destroy_effects(state, to_destroy, !fast_path);
	} else {
		group = {
			pending: new Set(to_destroy),
			done: /* @__PURE__ */ new Set()
		};
		(state.outrogroups ??= /* @__PURE__ */ new Set()).add(group);
	}
}
/**
* @param {EachState} state
* @param {Effect[]} to_destroy
* @param {boolean} remove_dom
*/
function destroy_effects(state, to_destroy, remove_dom = true) {
	/** @type {Set<Effect> | undefined} */
	var preserved_effects;
	if (state.pending.size > 0) {
		preserved_effects = /* @__PURE__ */ new Set();
		for (const keys of state.pending.values()) for (const key of keys) preserved_effects.add(
			/** @type {EachItem} */
			state.items.get(key).e
		);
	}
	for (var i = 0; i < to_destroy.length; i++) {
		var e = to_destroy[i];
		if (preserved_effects?.has(e)) {
			e.f |= EFFECT_OFFSCREEN;
			move_effect(e, document.createDocumentFragment());
		} else destroy_effect(to_destroy[i], remove_dom);
	}
}
/** @type {TemplateNode} */
var offscreen_anchor;
/**
* @template V
* @param {Element | Comment} node The next sibling node, or the parent node if this is a 'controlled' block
* @param {number} flags
* @param {() => V[]} get_collection
* @param {(value: V, index: number) => any} get_key
* @param {(anchor: Node, item: MaybeSource<V>, index: MaybeSource<number>) => void} render_fn
* @param {null | ((anchor: Node) => void)} fallback_fn
* @returns {void}
*/
function each(node, flags, get_collection, get_key, render_fn, fallback_fn = null) {
	var anchor = node;
	/** @type {Map<any, EachItem>} */
	var items = /* @__PURE__ */ new Map();
	if ((flags & 4) !== 0) {
		var parent_node = node;
		anchor = hydrating ? set_hydrate_node(/* @__PURE__ */ get_first_child(parent_node)) : parent_node.appendChild(create_text());
	}
	if (hydrating) hydrate_next();
	/** @type {Effect | null} */
	var fallback = null;
	var each_array = /* @__PURE__ */ derived_safe_equal(() => {
		var collection = get_collection();
		return is_array(collection) ? collection : collection == null ? [] : array_from(collection);
	});
	/** @type {V[]} */
	var array;
	/** @type {Map<Batch, Set<any>>} */
	var pending = /* @__PURE__ */ new Map();
	var first_run = true;
	/**
	* @param {Batch} batch
	*/
	function commit(batch) {
		if ((state.effect.f & 16384) !== 0) return;
		state.pending.delete(batch);
		state.fallback = fallback;
		reconcile(state, array, anchor, flags, get_key);
		if (fallback !== null) if (array.length === 0) if ((fallback.f & 33554432) === 0) resume_effect(fallback);
		else {
			fallback.f ^= EFFECT_OFFSCREEN;
			move(fallback, null, anchor);
		}
		else pause_effect(fallback, () => {
			fallback = null;
		});
	}
	/**
	* @param {Batch} batch
	*/
	function discard(batch) {
		state.pending.delete(batch);
	}
	/** @type {EachState} */
	var state = {
		effect: block(() => {
			array = get(each_array);
			var length = array.length;
			/** `true` if there was a hydration mismatch. Needs to be a `let` or else it isn't treeshaken out */
			let mismatch = false;
			if (hydrating) {
				if (read_hydration_instruction(anchor) === "[!" !== (length === 0)) {
					anchor = skip_nodes();
					set_hydrate_node(anchor);
					set_hydrating(false);
					mismatch = true;
				}
			}
			var keys = /* @__PURE__ */ new Set();
			var batch = current_batch;
			var defer = should_defer_append();
			for (var index = 0; index < length; index += 1) {
				if (hydrating && hydrate_node.nodeType === 8 && hydrate_node.data === "]") {
					anchor = hydrate_node;
					mismatch = true;
					set_hydrating(false);
				}
				var value = array[index];
				var key = get_key(value, index);
				var item = first_run ? null : items.get(key);
				if (item) {
					if (item.v) internal_set(item.v, value);
					if (item.i) internal_set(item.i, index);
					if (defer) batch.unskip_effect(item.e);
				} else {
					item = create_item(items, first_run ? anchor : offscreen_anchor ??= create_text(), value, key, index, render_fn, flags, get_collection);
					if (!first_run) item.e.f |= EFFECT_OFFSCREEN;
					items.set(key, item);
				}
				keys.add(key);
			}
			if (length === 0 && fallback_fn && !fallback) if (first_run) fallback = branch(() => fallback_fn(anchor));
			else {
				fallback = branch(() => fallback_fn(offscreen_anchor ??= create_text()));
				fallback.f |= EFFECT_OFFSCREEN;
			}
			if (length > keys.size) each_key_duplicate("", "", "");
			if (hydrating && length > 0) set_hydrate_node(skip_nodes());
			if (!first_run) {
				pending.set(batch, keys);
				if (defer) {
					for (const [key, item] of items) if (!keys.has(key)) batch.skip_effect(item.e);
					batch.oncommit(commit);
					batch.ondiscard(discard);
				} else commit(batch);
			}
			if (mismatch) set_hydrating(true);
			get(each_array);
		}),
		flags,
		items,
		pending,
		outrogroups: null,
		fallback
	};
	first_run = false;
	if (hydrating) anchor = hydrate_node;
}
/**
* Skip past any non-branch effects (which could be created with `createSubscriber`, for example) to find the next branch effect
* @param {Effect | null} effect
* @returns {Effect | null}
*/
function skip_to_branch(effect) {
	while (effect !== null && (effect.f & 32) === 0) effect = effect.next;
	return effect;
}
/**
* Add, remove, or reorder items output by an each block as its input changes
* @template V
* @param {EachState} state
* @param {Array<V>} array
* @param {Element | Comment | Text} anchor
* @param {number} flags
* @param {(value: V, index: number) => any} get_key
* @returns {void}
*/
function reconcile(state, array, anchor, flags, get_key) {
	var is_animated = (flags & 8) !== 0;
	var length = array.length;
	var items = state.items;
	var current = skip_to_branch(state.effect.first);
	/** @type {undefined | Set<Effect>} */
	var seen;
	/** @type {Effect | null} */
	var prev = null;
	/** @type {undefined | Set<Effect>} */
	var to_animate;
	/** @type {Effect[]} */
	var matched = [];
	/** @type {Effect[]} */
	var stashed = [];
	/** @type {V} */
	var value;
	/** @type {any} */
	var key;
	/** @type {Effect | undefined} */
	var effect;
	/** @type {number} */
	var i;
	if (is_animated) for (i = 0; i < length; i += 1) {
		value = array[i];
		key = get_key(value, i);
		effect = items.get(key).e;
		if ((effect.f & 33554432) === 0) {
			effect.nodes?.a?.measure();
			(to_animate ??= /* @__PURE__ */ new Set()).add(effect);
		}
	}
	for (i = 0; i < length; i += 1) {
		value = array[i];
		key = get_key(value, i);
		effect = items.get(key).e;
		if (state.outrogroups !== null) for (const group of state.outrogroups) {
			group.pending.delete(effect);
			group.done.delete(effect);
		}
		if ((effect.f & 8192) !== 0) {
			resume_effect(effect);
			if (is_animated) {
				effect.nodes?.a?.unfix();
				(to_animate ??= /* @__PURE__ */ new Set()).delete(effect);
			}
		}
		if ((effect.f & 33554432) !== 0) {
			effect.f ^= EFFECT_OFFSCREEN;
			if (effect === current) move(effect, null, anchor);
			else {
				var next = prev ? prev.next : current;
				if (effect === state.effect.last) state.effect.last = effect.prev;
				if (effect.prev) effect.prev.next = effect.next;
				if (effect.next) effect.next.prev = effect.prev;
				link(state, prev, effect);
				link(state, effect, next);
				move(effect, next, anchor);
				prev = effect;
				matched = [];
				stashed = [];
				current = skip_to_branch(prev.next);
				continue;
			}
		}
		if (effect !== current) {
			if (seen !== void 0 && seen.has(effect)) {
				if (matched.length < stashed.length) {
					var start = stashed[0];
					var j;
					prev = start.prev;
					var a = matched[0];
					var b = matched[matched.length - 1];
					for (j = 0; j < matched.length; j += 1) move(matched[j], start, anchor);
					for (j = 0; j < stashed.length; j += 1) seen.delete(stashed[j]);
					link(state, a.prev, b.next);
					link(state, prev, a);
					link(state, b, start);
					current = start;
					prev = b;
					i -= 1;
					matched = [];
					stashed = [];
				} else {
					seen.delete(effect);
					move(effect, current, anchor);
					link(state, effect.prev, effect.next);
					link(state, effect, prev === null ? state.effect.first : prev.next);
					link(state, prev, effect);
					prev = effect;
				}
				continue;
			}
			matched = [];
			stashed = [];
			while (current !== null && current !== effect) {
				(seen ??= /* @__PURE__ */ new Set()).add(current);
				stashed.push(current);
				current = skip_to_branch(current.next);
			}
			if (current === null) continue;
		}
		if ((effect.f & 33554432) === 0) matched.push(effect);
		prev = effect;
		current = skip_to_branch(effect.next);
	}
	if (state.outrogroups !== null) {
		for (const group of state.outrogroups) if (group.pending.size === 0) {
			destroy_effects(state, array_from(group.done));
			state.outrogroups?.delete(group);
		}
		if (state.outrogroups.size === 0) state.outrogroups = null;
	}
	if (current !== null || seen !== void 0) {
		/** @type {Effect[]} */
		var to_destroy = [];
		if (seen !== void 0) {
			for (effect of seen) if ((effect.f & 8192) === 0) to_destroy.push(effect);
		}
		while (current !== null) {
			if ((current.f & 8192) === 0 && current !== state.fallback) to_destroy.push(current);
			current = skip_to_branch(current.next);
		}
		var destroy_length = to_destroy.length;
		if (destroy_length > 0) {
			var controlled_anchor = (flags & 4) !== 0 && length === 0 ? anchor : null;
			if (is_animated) {
				for (i = 0; i < destroy_length; i += 1) to_destroy[i].nodes?.a?.measure();
				for (i = 0; i < destroy_length; i += 1) to_destroy[i].nodes?.a?.fix();
			}
			pause_effects(state, to_destroy, controlled_anchor);
		}
	}
	if (is_animated) queue_micro_task(() => {
		if (to_animate === void 0) return;
		for (effect of to_animate) effect.nodes?.a?.apply();
	});
}
/**
* @template V
* @param {Map<any, EachItem>} items
* @param {Node} anchor
* @param {V} value
* @param {unknown} key
* @param {number} index
* @param {(anchor: Node, item: V | Source<V>, index: number | Value<number>, collection: () => V[]) => void} render_fn
* @param {number} flags
* @param {() => V[]} get_collection
* @returns {EachItem}
*/
function create_item(items, anchor, value, key, index, render_fn, flags, get_collection) {
	var v = (flags & 1) !== 0 ? (flags & 16) === 0 ? /* @__PURE__ */ mutable_source(value, false, false) : source(value) : null;
	var i = (flags & 2) !== 0 ? source(index) : null;
	return {
		v,
		i,
		e: branch(() => {
			render_fn(anchor, v ?? value, i ?? index, get_collection);
			return () => {
				items.delete(key);
			};
		})
	};
}
/**
* @param {Effect} effect
* @param {Effect | null} next
* @param {Text | Element | Comment} anchor
*/
function move(effect, next, anchor) {
	if (!effect.nodes) return;
	var node = effect.nodes.start;
	var end = effect.nodes.end;
	var dest = next && (next.f & 33554432) === 0 ? next.nodes.start : anchor;
	while (node !== null) {
		var next_node = /* @__PURE__ */ get_next_sibling(node);
		dest.before(node);
		if (node === end) return;
		node = next_node;
	}
}
/**
* @param {EachState} state
* @param {Effect | null} prev
* @param {Effect | null} next
*/
function link(state, prev, next) {
	if (prev === null) state.effect.first = next;
	else prev.next = next;
	if (next === null) state.effect.last = prev;
	else next.prev = prev;
}
/**
* @param {Element | Text | Comment} node
* @param {() => string | TrustedHTML} get_value
* @param {boolean} [is_controlled]
* @param {boolean} [svg]
* @param {boolean} [mathml]
* @param {boolean} [skip_warning]
* @returns {void}
*/
function html(node, get_value, is_controlled = false, svg = false, mathml = false, skip_warning = false) {
	var anchor = node;
	/** @type {string | TrustedHTML} */
	var value = "";
	if (is_controlled) {
		var parent_node = node;
		if (hydrating) anchor = set_hydrate_node(/* @__PURE__ */ get_first_child(parent_node));
	}
	template_effect(() => {
		var effect = active_effect;
		if (value === (value = get_value() ?? "")) {
			if (hydrating) hydrate_next();
			return;
		}
		if (is_controlled && !hydrating) {
			effect.nodes = null;
			parent_node.innerHTML = value;
			if (value !== "") assign_nodes(/* @__PURE__ */ get_first_child(parent_node), parent_node.lastChild);
			return;
		}
		if (effect.nodes !== null) {
			remove_effect_dom(effect.nodes.start, effect.nodes.end);
			effect.nodes = null;
		}
		if (value === "") return;
		if (hydrating) {
			hydrate_node.data;
			/** @type {TemplateNode | null} */
			var next = hydrate_next();
			var last = next;
			while (next !== null && (next.nodeType !== 8 || next.data !== "")) {
				last = next;
				next = /* @__PURE__ */ get_next_sibling(next);
			}
			if (next === null) {
				hydration_mismatch();
				throw HYDRATION_ERROR;
			}
			assign_nodes(hydrate_node, last);
			anchor = set_hydrate_node(next);
			return;
		}
		var wrapper = create_element(svg ? "svg" : mathml ? "math" : "template", svg ? NAMESPACE_SVG : mathml ? NAMESPACE_MATHML : void 0);
		wrapper.innerHTML = value;
		/** @type {DocumentFragment | Element} */
		var node = svg || mathml ? wrapper : 		/** @type {HTMLTemplateElement} */ wrapper.content;
		assign_nodes(/* @__PURE__ */ get_first_child(node), node.lastChild);
		if (svg || mathml) while (/* @__PURE__ */ get_first_child(node)) anchor.before(/* @__PURE__ */ get_first_child(node));
		else anchor.before(node);
	});
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/blocks/snippet.js
/** @import { Snippet } from 'svelte' */
/** @import { TemplateNode } from '#client' */
/** @import { Getters } from '#shared' */
/**
* @template {(node: TemplateNode, ...args: any[]) => void} SnippetFn
* @param {TemplateNode} node
* @param {() => SnippetFn | null | undefined} get_snippet
* @param {(() => any)[]} args
* @returns {void}
*/
function snippet(node, get_snippet, ...args) {
	var branches = new BranchManager(node);
	block(() => {
		const snippet = get_snippet() ?? null;
		branches.ensure(snippet, snippet && ((anchor) => snippet(anchor, ...args)));
	}, EFFECT_TRANSPARENT);
}
//#endregion
//#region node_modules/svelte/src/internal/client/timing.js
/** @import { Raf } from '#client' */
var now = () => performance.now();
/** @type {Raf} */
var raf = {
	tick: (_) => requestAnimationFrame(_),
	now: () => now(),
	tasks: /* @__PURE__ */ new Set()
};
//#endregion
//#region node_modules/svelte/src/internal/client/loop.js
/** @import { TaskCallback, Task, TaskEntry } from '#client' */
/**
* @returns {void}
*/
function run_tasks() {
	const now = raf.now();
	raf.tasks.forEach((task) => {
		if (!task.c(now)) {
			raf.tasks.delete(task);
			task.f();
		}
	});
	if (raf.tasks.size !== 0) raf.tick(run_tasks);
}
/**
* Creates a new task that runs on each raf frame
* until it returns a falsy value or is aborted
* @param {TaskCallback} callback
* @returns {Task}
*/
function loop(callback) {
	/** @type {TaskEntry} */
	let task;
	if (raf.tasks.size === 0) raf.tick(run_tasks);
	return {
		promise: new Promise((fulfill) => {
			raf.tasks.add(task = {
				c: callback,
				f: fulfill
			});
		}),
		abort() {
			raf.tasks.delete(task);
		}
	};
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/elements/transitions.js
/** @import { AnimateFn, Animation, AnimationConfig, EachItem, Effect, EffectNodes, TransitionFn, TransitionManager } from '#client' */
/**
* @param {Element} element
* @param {'introstart' | 'introend' | 'outrostart' | 'outroend'} type
* @returns {void}
*/
function dispatch_event(element, type) {
	without_reactive_context(() => {
		element.dispatchEvent(new CustomEvent(type));
	});
}
/**
* Converts a property to the camel-case format expected by Element.animate(), KeyframeEffect(), and KeyframeEffect.setKeyframes().
* @param {string} style
* @returns {string}
*/
function css_property_to_camelcase(style) {
	if (style === "float") return "cssFloat";
	if (style === "offset") return "cssOffset";
	if (style.startsWith("--")) return style;
	const parts = style.split("-");
	if (parts.length === 1) return parts[0];
	return parts[0] + parts.slice(1).map(
		/** @param {any} word */
		(word) => word[0].toUpperCase() + word.slice(1)
	).join("");
}
/**
* @param {string} css
* @returns {Keyframe}
*/
function css_to_keyframe(css) {
	/** @type {Keyframe} */
	const keyframe = {};
	const parts = css.split(";");
	for (const part of parts) {
		const [property, value] = part.split(":");
		if (!property || value === void 0) break;
		const formatted_property = css_property_to_camelcase(property.trim());
		keyframe[formatted_property] = value.trim();
	}
	return keyframe;
}
/** @param {number} t */
var linear$2 = (t) => t;
/**
* Called inside block effects as `$.transition(...)`. This creates a transition manager and
* attaches it to the current effect — later, inside `pause_effect` and `resume_effect`, we
* use this to create `intro` and `outro` transitions.
* @template P
* @param {number} flags
* @param {HTMLElement} element
* @param {() => TransitionFn<P | undefined>} get_fn
* @param {(() => P) | null} get_params
* @returns {void}
*/
function transition(flags, element, get_fn, get_params) {
	var is_intro = (flags & 1) !== 0;
	var is_outro = (flags & 2) !== 0;
	var is_both = is_intro && is_outro;
	var is_global = (flags & 4) !== 0;
	/** @type {'in' | 'out' | 'both'} */
	var direction = is_both ? "both" : is_intro ? "in" : "out";
	/** @type {AnimationConfig | ((opts: { direction: 'in' | 'out' }) => AnimationConfig) | undefined} */
	var current_options;
	var inert = element.inert;
	/**
	* The default overflow style, stashed so we can revert changes during the transition
	* that are necessary to work around a Safari <18 bug
	* TODO 6.0 remove this, if older versions of Safari have died out enough
	*/
	var overflow = element.style.overflow;
	/** @type {Animation | undefined} */
	var intro;
	/** @type {Animation | undefined} */
	var outro;
	function get_options() {
		return without_reactive_context(() => {
			return current_options ??= get_fn()(element, get_params?.() ?? {}, { direction });
		});
	}
	/** @type {TransitionManager} */
	var transition = {
		is_global,
		in() {
			element.inert = inert;
			if (!is_intro) {
				outro?.abort();
				outro?.reset?.();
				return;
			}
			if (!is_outro) intro?.abort();
			intro = animate(element, get_options(), outro, 1, () => {
				dispatch_event(element, "introstart");
			}, () => {
				dispatch_event(element, "introend");
				intro?.abort();
				intro = current_options = void 0;
				element.style.overflow = overflow;
			});
		},
		out(fn) {
			if (!is_outro) {
				fn?.();
				current_options = void 0;
				return;
			}
			element.inert = true;
			outro = animate(element, get_options(), intro, 0, () => {
				dispatch_event(element, "outrostart");
			}, () => {
				dispatch_event(element, "outroend");
				fn?.();
			});
		},
		stop: () => {
			intro?.abort();
			outro?.abort();
		}
	};
	var e = active_effect;
	(e.nodes.t ??= []).push(transition);
	if (is_intro && should_intro) {
		var run = is_global;
		if (!run) {
			var block = e.parent;
			while (block && (block.f & 65536) !== 0) while (block = block.parent) if ((block.f & 16) !== 0) break;
			run = !block || (block.f & 32768) !== 0;
		}
		if (run) effect(() => {
			untrack(() => transition.in());
		});
	}
}
/**
* Animates an element, according to the provided configuration
* @param {Element} element
* @param {AnimationConfig | ((opts: { direction: 'in' | 'out' }) => AnimationConfig)} options
* @param {Animation | undefined} counterpart The corresponding intro/outro to this outro/intro
* @param {number} t2 The target `t` value — `1` for intro, `0` for outro
* @param {(() => void)} on_begin Called just before beginning the animation
* @param {(() => void)} on_finish Called after successfully completing the animation
* @returns {Animation}
*/
function animate(element, options, counterpart, t2, on_begin, on_finish) {
	var is_intro = t2 === 1;
	if (is_function(options)) {
		/** @type {Animation} */
		var a;
		var aborted = false;
		queue_micro_task(() => {
			if (aborted) return;
			a = animate(element, options({ direction: is_intro ? "in" : "out" }), counterpart, t2, on_begin, on_finish);
		});
		return {
			abort: () => {
				aborted = true;
				a?.abort();
			},
			deactivate: () => a.deactivate(),
			reset: () => a.reset(),
			t: () => a.t()
		};
	}
	counterpart?.deactivate();
	if (!options?.duration && !options?.delay) {
		on_begin();
		on_finish();
		return {
			abort: noop,
			deactivate: noop,
			reset: noop,
			t: () => t2
		};
	}
	const { delay = 0, css, tick, easing = linear$2 } = options;
	var keyframes = [];
	if (is_intro && counterpart === void 0) {
		if (tick) tick(0, 1);
		if (css) {
			var styles = css_to_keyframe(css(0, 1));
			keyframes.push(styles, styles);
		}
	}
	var get_t = () => 1 - t2;
	var animation = element.animate(keyframes, {
		duration: delay,
		fill: "forwards"
	});
	animation.onfinish = () => {
		animation.cancel();
		on_begin();
		var t1 = counterpart?.t() ?? 1 - t2;
		counterpart?.abort();
		var delta = t2 - t1;
		var duration = options.duration * Math.abs(delta);
		var keyframes = [];
		if (duration > 0) {
			/**
			* Whether or not the CSS includes `overflow: hidden`, in which case we need to
			* add it as an inline style to work around a Safari <18 bug
			* TODO 6.0 remove this, if possible
			*/
			var needs_overflow_hidden = false;
			if (css) {
				var n = Math.ceil(duration / (1e3 / 60));
				for (var i = 0; i <= n; i += 1) {
					var t = t1 + delta * easing(i / n);
					var styles = css_to_keyframe(css(t, 1 - t));
					keyframes.push(styles);
					needs_overflow_hidden ||= styles.overflow === "hidden";
				}
			}
			if (needs_overflow_hidden)
 /** @type {HTMLElement} */ element.style.overflow = "hidden";
			get_t = () => {
				var time = animation.currentTime;
				return t1 + delta * easing(time / duration);
			};
			if (tick) loop(() => {
				if (animation.playState !== "running") return false;
				var t = get_t();
				tick(t, 1 - t);
				return true;
			});
		}
		animation = element.animate(keyframes, {
			duration,
			fill: "forwards"
		});
		animation.onfinish = () => {
			get_t = () => t2;
			tick?.(t2, 1 - t2);
			on_finish();
		};
	};
	return {
		abort: () => {
			if (animation) {
				animation.cancel();
				animation.effect = null;
				animation.onfinish = noop;
			}
		},
		deactivate: () => {
			on_finish = noop;
		},
		reset: () => {
			if (t2 === 0) tick?.(1, 0);
		},
		t: () => get_t()
	};
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/blocks/svelte-element.js
/** @import { Effect, EffectNodes, TemplateNode } from '#client' */
/**
* @param {Comment | Element} node
* @param {() => string} get_tag
* @param {boolean} is_svg
* @param {undefined | ((element: Element, anchor: Node | null) => void)} render_fn,
* @param {undefined | (() => string)} get_namespace
* @param {undefined | [number, number]} location
* @returns {void}
*/
function element(node, get_tag, is_svg, render_fn, get_namespace, location) {
	let was_hydrating = hydrating;
	if (hydrating) hydrate_next();
	/** @type {null | Element} */
	var element = null;
	if (hydrating && hydrate_node.nodeType === 1) {
		element = hydrate_node;
		hydrate_next();
	}
	var anchor = hydrating ? hydrate_node : node;
	var branches = new BranchManager(anchor, false);
	block(() => {
		const next_tag = get_tag() || null;
		var ns = get_namespace ? get_namespace() : is_svg || next_tag === "svg" ? NAMESPACE_SVG : void 0;
		if (next_tag === null) {
			branches.ensure(null, null);
			set_should_intro(true);
			return;
		}
		branches.ensure(next_tag, (anchor) => {
			if (next_tag) {
				element = hydrating ? element : create_element(next_tag, ns);
				assign_nodes(element, element);
				if (render_fn) {
					if (hydrating && is_raw_text_element(next_tag)) element.append(document.createComment(""));
					var child_anchor = hydrating ? /* @__PURE__ */ get_first_child(element) : element.appendChild(create_text());
					if (hydrating) if (child_anchor === null) set_hydrating(false);
					else set_hydrate_node(child_anchor);
					render_fn(element, child_anchor);
				}
				/** @type {Effect & { nodes: EffectNodes }} */ active_effect.nodes.end = element;
				anchor.before(element);
			}
			if (hydrating) set_hydrate_node(anchor);
		});
		set_should_intro(true);
		return () => {
			if (next_tag) set_should_intro(false);
		};
	}, EFFECT_TRANSPARENT);
	teardown(() => {
		set_should_intro(true);
	});
	if (was_hydrating) {
		set_hydrating(true);
		set_hydrate_node(anchor);
	}
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/blocks/svelte-head.js
/** @import { TemplateNode } from '#client' */
/**
* @param {string} hash
* @param {(anchor: Node) => void} render_fn
* @returns {void}
*/
function head(hash, render_fn) {
	let previous_hydrate_node = null;
	let was_hydrating = hydrating;
	/** @type {Comment | Text} */
	var anchor;
	if (hydrating) {
		previous_hydrate_node = hydrate_node;
		var head_anchor = /* @__PURE__ */ get_first_child(document.head);
		while (head_anchor !== null && (head_anchor.nodeType !== 8 || head_anchor.data !== hash)) head_anchor = /* @__PURE__ */ get_next_sibling(head_anchor);
		if (head_anchor === null) set_hydrating(false);
		else {
			var start = /* @__PURE__ */ get_next_sibling(head_anchor);
			head_anchor.remove();
			set_hydrate_node(start);
		}
	}
	if (!hydrating) anchor = document.head.appendChild(create_text());
	try {
		block(() => {
			var e = branch(() => render_fn(anchor));
			e.f |= HEAD_EFFECT;
		});
	} finally {
		if (was_hydrating) {
			set_hydrating(true);
			set_hydrate_node(previous_hydrate_node);
		}
	}
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/elements/actions.js
/** @import { ActionPayload } from '#client' */
/**
* @template P
* @param {Element} dom
* @param {(dom: Element, value?: P) => ActionPayload<P>} action
* @param {() => P} [get_value]
* @returns {void}
*/
function action(dom, action, get_value) {
	effect(() => {
		var payload = untrack(() => action(dom, get_value?.()) || {});
		if (get_value && payload?.update) {
			var inited = false;
			/** @type {P} */
			var prev = {};
			render_effect(() => {
				var value = get_value();
				deep_read_state(value);
				if (inited && safe_not_equal(prev, value)) {
					prev = value;
					/** @type {Function} */ payload.update(value);
				}
			});
			inited = true;
		}
		if (payload?.destroy) return () => payload.destroy();
	});
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/elements/attachments.js
/** @import { Effect } from '#client' */
/**
* @param {Element} node
* @param {() => (node: Element) => void} get_fn
*/
function attach(node, get_fn) {
	/** @type {false | undefined | ((node: Element) => void)} */
	var fn = void 0;
	/** @type {Effect | null} */
	var e;
	managed(() => {
		if (fn !== (fn = get_fn())) {
			if (e) {
				destroy_effect(e);
				e = null;
			}
			if (fn) e = branch(() => {
				effect(() => fn(node));
			});
		}
	});
}
//#endregion
//#region node_modules/clsx/dist/clsx.mjs
function r(e) {
	var t, f, n = "";
	if ("string" == typeof e || "number" == typeof e) n += e;
	else if ("object" == typeof e) if (Array.isArray(e)) {
		var o = e.length;
		for (t = 0; t < o; t++) e[t] && (f = r(e[t])) && (n && (n += " "), n += f);
	} else for (f in e) e[f] && (n && (n += " "), n += f);
	return n;
}
function clsx$1() {
	for (var e, t, f = 0, n = "", o = arguments.length; f < o; f++) (e = arguments[f]) && (t = r(e)) && (n && (n += " "), n += t);
	return n;
}
//#endregion
//#region node_modules/svelte/src/internal/shared/attributes.js
/**
* Small wrapper around clsx to preserve Svelte's (weird) handling of falsy values.
* TODO Svelte 6 revisit this, and likely turn all falsy values into the empty string (what clsx also does)
* @param  {any} value
*/
function clsx(value) {
	if (typeof value === "object") return clsx$1(value);
	else return value ?? "";
}
var whitespace = [..." 	\n\r\f\xA0\v﻿"];
/**
* @param {any} value
* @param {string | null} [hash]
* @param {Record<string, boolean>} [directives]
* @returns {string | null}
*/
function to_class(value, hash, directives) {
	var classname = value == null ? "" : "" + value;
	if (hash) classname = classname ? classname + " " + hash : hash;
	if (directives) {
		for (var key of Object.keys(directives)) if (directives[key]) classname = classname ? classname + " " + key : key;
		else if (classname.length) {
			var len = key.length;
			var a = 0;
			while ((a = classname.indexOf(key, a)) >= 0) {
				var b = a + len;
				if ((a === 0 || whitespace.includes(classname[a - 1])) && (b === classname.length || whitespace.includes(classname[b]))) classname = (a === 0 ? "" : classname.substring(0, a)) + classname.substring(b + 1);
				else a = b;
			}
		}
	}
	return classname === "" ? null : classname;
}
/**
*
* @param {Record<string,any>} styles
* @param {boolean} important
*/
function append_styles(styles, important = false) {
	var separator = important ? " !important;" : ";";
	var css = "";
	for (var key of Object.keys(styles)) {
		var value = styles[key];
		if (value != null && value !== "") css += " " + key + ": " + value + separator;
	}
	return css;
}
/**
* @param {string} name
* @returns {string}
*/
function to_css_name(name) {
	if (name[0] !== "-" || name[1] !== "-") return name.toLowerCase();
	return name;
}
/**
* @param {any} value
* @param {Record<string, any> | [Record<string, any>, Record<string, any>]} [styles]
* @returns {string | null}
*/
function to_style(value, styles) {
	if (styles) {
		var new_style = "";
		/** @type {Record<string,any> | undefined} */
		var normal_styles;
		/** @type {Record<string,any> | undefined} */
		var important_styles;
		if (Array.isArray(styles)) {
			normal_styles = styles[0];
			important_styles = styles[1];
		} else normal_styles = styles;
		if (value) {
			value = String(value).replaceAll(/\s*\/\*.*?\*\/\s*/g, "").trim();
			/** @type {boolean | '"' | "'"} */
			var in_str = false;
			var in_apo = 0;
			var in_comment = false;
			var reserved_names = [];
			if (normal_styles) reserved_names.push(...Object.keys(normal_styles).map(to_css_name));
			if (important_styles) reserved_names.push(...Object.keys(important_styles).map(to_css_name));
			var start_index = 0;
			var name_index = -1;
			const len = value.length;
			for (var i = 0; i < len; i++) {
				var c = value[i];
				if (in_comment) {
					if (c === "/" && value[i - 1] === "*") in_comment = false;
				} else if (in_str) {
					if (in_str === c) in_str = false;
				} else if (c === "/" && value[i + 1] === "*") in_comment = true;
				else if (c === "\"" || c === "'") in_str = c;
				else if (c === "(") in_apo++;
				else if (c === ")") in_apo--;
				if (!in_comment && in_str === false && in_apo === 0) {
					if (c === ":" && name_index === -1) name_index = i;
					else if (c === ";" || i === len - 1) {
						if (name_index !== -1) {
							var name = to_css_name(value.substring(start_index, name_index).trim());
							if (!reserved_names.includes(name)) {
								if (c !== ";") i++;
								var property = value.substring(start_index, i).trim();
								new_style += " " + property + ";";
							}
						}
						start_index = i + 1;
						name_index = -1;
					}
				}
			}
		}
		if (normal_styles) new_style += append_styles(normal_styles);
		if (important_styles) new_style += append_styles(important_styles, true);
		new_style = new_style.trim();
		return new_style === "" ? null : new_style;
	}
	return value == null ? null : String(value);
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/elements/class.js
/**
* @param {Element} dom
* @param {boolean | number} is_html
* @param {string | null} value
* @param {string} [hash]
* @param {Record<string, any>} [prev_classes]
* @param {Record<string, any>} [next_classes]
* @returns {Record<string, boolean> | undefined}
*/
function set_class(dom, is_html, value, hash, prev_classes, next_classes) {
	var prev = dom[CLASS_CACHE];
	if (hydrating || prev !== value || prev === void 0) {
		var next_class_name = to_class(value, hash, next_classes);
		if (!hydrating || next_class_name !== dom.getAttribute("class")) if (next_class_name == null) dom.removeAttribute("class");
		else if (is_html) dom.className = next_class_name;
		else dom.setAttribute("class", next_class_name);
		/** @type {any} */ dom[CLASS_CACHE] = value;
	} else if (next_classes && prev_classes !== next_classes) for (var key in next_classes) {
		var is_present = !!next_classes[key];
		if (prev_classes == null || is_present !== !!prev_classes[key]) dom.classList.toggle(key, is_present);
	}
	return next_classes;
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/elements/style.js
/**
* @param {Element & ElementCSSInlineStyle} dom
* @param {Record<string, any>} prev
* @param {Record<string, any>} next
* @param {string} [priority]
*/
function update_styles(dom, prev = {}, next, priority) {
	for (var key in next) {
		var value = next[key];
		if (prev[key] !== value) if (next[key] == null) dom.style.removeProperty(key);
		else dom.style.setProperty(key, value, priority);
	}
}
/**
* @param {Element & ElementCSSInlineStyle} dom
* @param {string | null} value
* @param {Record<string, any> | [Record<string, any>, Record<string, any>]} [prev_styles]
* @param {Record<string, any> | [Record<string, any>, Record<string, any>]} [next_styles]
*/
function set_style(dom, value, prev_styles, next_styles) {
	var prev = dom[STYLE_CACHE];
	if (hydrating || prev !== value) {
		var next_style_attr = to_style(value, next_styles);
		if (!hydrating || next_style_attr !== dom.getAttribute("style")) if (next_style_attr == null) dom.removeAttribute("style");
		else dom.style.cssText = next_style_attr;
		/** @type {any} */ dom[STYLE_CACHE] = value;
	} else if (next_styles) if (Array.isArray(next_styles)) {
		update_styles(dom, prev_styles?.[0], next_styles[0]);
		update_styles(dom, prev_styles?.[1], next_styles[1], "important");
	} else update_styles(dom, prev_styles, next_styles);
	return next_styles;
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/elements/bindings/select.js
/**
* Selects the correct option(s) (depending on whether this is a multiple select)
* @template V
* @param {HTMLSelectElement} select
* @param {V} value
* @param {boolean} mounting
*/
function select_option(select, value, mounting = false) {
	if (select.multiple) {
		if (value == void 0) return;
		if (!is_array(value)) return select_multiple_invalid_value();
		for (var option of select.options) option.selected = value.includes(get_option_value(option));
		return;
	}
	for (option of select.options) if (is(get_option_value(option), value)) {
		option.selected = true;
		return;
	}
	if (!mounting || value !== void 0) select.selectedIndex = -1;
}
/**
* Selects the correct option(s) if `value` is given,
* and then sets up a mutation observer to sync the
* current selection to the dom when it changes. Such
* changes could for example occur when options are
* inside an `#each` block.
* @param {HTMLSelectElement} select
*/
function init_select(select) {
	var observer = new MutationObserver(() => {
		select_option(select, select.__value);
	});
	observer.observe(select, {
		childList: true,
		subtree: true,
		attributes: true,
		attributeFilter: ["value"]
	});
	teardown(() => {
		observer.disconnect();
	});
}
/**
* @param {HTMLSelectElement} select
* @param {() => unknown} get
* @param {(value: unknown) => void} set
* @returns {void}
*/
function bind_select_value(select, get, set = get) {
	var batches = /* @__PURE__ */ new WeakSet();
	var mounting = true;
	listen_to_event_and_reset_event(select, "change", (is_reset) => {
		var query = is_reset ? "[selected]" : ":checked";
		/** @type {unknown} */
		var value;
		if (select.multiple) value = [].map.call(select.querySelectorAll(query), get_option_value);
		else {
			/** @type {HTMLOptionElement | null} */
			var selected_option = select.querySelector(query) ?? select.querySelector("option:not([disabled])");
			value = selected_option && get_option_value(selected_option);
		}
		set(value);
		select.__value = value;
		if (current_batch !== null) batches.add(current_batch);
	});
	effect(() => {
		var value = get();
		if (select === document.activeElement) {
			var batch = async_mode_flag ? previous_batch : current_batch;
			if (batches.has(batch)) return;
		}
		select_option(select, value, mounting);
		if (mounting && value === void 0) {
			/** @type {HTMLOptionElement | null} */
			var selected_option = select.querySelector(":checked");
			if (selected_option !== null) {
				value = get_option_value(selected_option);
				set(value);
			}
		}
		select.__value = value;
		mounting = false;
	});
	init_select(select);
}
/** @param {HTMLOptionElement} option */
function get_option_value(option) {
	if ("__value" in option) return option.__value;
	else return option.value;
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/elements/attributes.js
/** @import { Blocker, Effect } from '#client' */
var CLASS = Symbol("class");
var STYLE = Symbol("style");
var IS_CUSTOM_ELEMENT = Symbol("is custom element");
var IS_HTML = Symbol("is html");
var LINK_TAG = IS_XHTML ? "link" : "LINK";
var INPUT_TAG = IS_XHTML ? "input" : "INPUT";
var OPTION_TAG = IS_XHTML ? "option" : "OPTION";
var SELECT_TAG = IS_XHTML ? "select" : "SELECT";
var PROGRESS_TAG = IS_XHTML ? "progress" : "PROGRESS";
/**
* The value/checked attribute in the template actually corresponds to the defaultValue property, so we need
* to remove it upon hydration to avoid a bug when someone resets the form value.
* @param {HTMLInputElement} input
* @returns {void}
*/
function remove_input_defaults(input) {
	if (!hydrating) return;
	var already_removed = false;
	var remove_defaults = () => {
		if (already_removed) return;
		already_removed = true;
		if (input.hasAttribute("value")) {
			var value = input.value;
			set_attribute(input, "value", null);
			input.value = value;
		}
		if (input.hasAttribute("checked")) {
			var checked = input.checked;
			set_attribute(input, "checked", null);
			input.checked = checked;
		}
	};
	/** @type {any} */ input[FORM_RESET_HANDLER] = remove_defaults;
	queue_micro_task(remove_defaults);
	add_form_reset_listener();
}
/**
* @param {Element} element
* @param {any} value
*/
function set_value(element, value) {
	var attributes = get_attributes(element);
	if (attributes.value === (attributes.value = value ?? void 0) || element.value === value && (value !== 0 || element.nodeName !== PROGRESS_TAG)) return;
	element.value = value ?? "";
}
/**
* @param {Element} element
* @param {boolean} checked
*/
function set_checked(element, checked) {
	var attributes = get_attributes(element);
	if (attributes.checked === (attributes.checked = checked ?? void 0)) return;
	element.checked = checked;
}
/**
* Sets the `selected` attribute on an `option` element.
* Not set through the property because that doesn't reflect to the DOM,
* which means it wouldn't be taken into account when a form is reset.
* @param {HTMLOptionElement} element
* @param {boolean} selected
*/
function set_selected(element, selected) {
	if (selected) {
		if (!element.hasAttribute("selected")) element.setAttribute("selected", "");
	} else element.removeAttribute("selected");
}
/**
* @param {Element} element
* @param {string} attribute
* @param {string | null} value
* @param {boolean} [skip_warning]
*/
function set_attribute(element, attribute, value, skip_warning) {
	var attributes = get_attributes(element);
	if (hydrating) {
		attributes[attribute] = element.getAttribute(attribute);
		if (attribute === "src" || attribute === "srcset" || attribute === "href" && element.nodeName === LINK_TAG) {
			if (!skip_warning);
			return;
		}
	}
	if (attributes[attribute] === (attributes[attribute] = value)) return;
	if (attribute === "loading") element[LOADING_ATTR_SYMBOL] = value;
	if (value == null) element.removeAttribute(attribute);
	else if (typeof value !== "string" && get_setters(element).includes(attribute)) element[attribute] = value;
	else element.setAttribute(attribute, value);
}
/**
* Spreads attributes onto a DOM element, taking into account the currently set attributes
* @param {Element & ElementCSSInlineStyle} element
* @param {Record<string | symbol, any> | undefined} prev
* @param {Record<string | symbol, any>} next New attributes - this function mutates this object
* @param {string} [css_hash]
* @param {boolean} [should_remove_defaults]
* @param {boolean} [skip_warning]
* @returns {Record<string, any>}
*/
function set_attributes(element, prev, next, css_hash, should_remove_defaults = false, skip_warning = false) {
	if (hydrating && should_remove_defaults && element.nodeName === INPUT_TAG) {
		var input = element;
		if (!((input.type === "checkbox" ? "defaultChecked" : "defaultValue") in next)) remove_input_defaults(input);
	}
	var attributes = get_attributes(element);
	var is_custom_element = attributes[IS_CUSTOM_ELEMENT];
	var preserve_attribute_case = !attributes[IS_HTML];
	let is_hydrating_custom_element = hydrating && is_custom_element;
	if (is_hydrating_custom_element) set_hydrating(false);
	var current = prev || {};
	var is_option_element = element.nodeName === OPTION_TAG;
	for (var key in prev) if (!(key in next)) next[key] = null;
	if (next.class) next.class = clsx(next.class);
	else if (css_hash || next[CLASS]) next.class = null;
	if (next[STYLE]) next.style ??= null;
	var setters = get_setters(element);
	for (const key in next) {
		let value = next[key];
		if (is_option_element && key === "value" && value == null) {
			element.value = element.__value = "";
			current[key] = value;
			continue;
		}
		if (key === "class") {
			set_class(element, element.namespaceURI === "http://www.w3.org/1999/xhtml", value, css_hash, prev?.[CLASS], next[CLASS]);
			current[key] = value;
			current[CLASS] = next[CLASS];
			continue;
		}
		if (key === "style") {
			set_style(element, value, prev?.[STYLE], next[STYLE]);
			current[key] = value;
			current[STYLE] = next[STYLE];
			continue;
		}
		var prev_value = current[key];
		if (value === prev_value && !(value === void 0 && element.hasAttribute(key))) continue;
		current[key] = value;
		var prefix = key[0] + key[1];
		if (prefix === "$$") continue;
		if (prefix === "on") {
			/** @type {{ capture?: true }} */
			const opts = {};
			const event_handle_key = "$$" + key;
			let event_name = key.slice(2);
			var is_delegated = can_delegate_event(event_name);
			if (is_capture_event(event_name)) {
				event_name = event_name.slice(0, -7);
				opts.capture = true;
			}
			if (!is_delegated && prev_value) {
				if (value != null) continue;
				element.removeEventListener(event_name, current[event_handle_key], opts);
				current[event_handle_key] = null;
			}
			if (is_delegated) {
				delegated(event_name, element, value);
				delegate([event_name]);
			} else if (value != null) {
				/**
				* @this {any}
				* @param {Event} evt
				*/
				function handle(evt) {
					current[key].call(this, evt);
				}
				current[event_handle_key] = create_event(event_name, element, handle, opts);
			}
		} else if (key === "style") set_attribute(element, key, value);
		else if (key === "autofocus") autofocus(element, Boolean(value));
		else if (!is_custom_element && (key === "__value" || key === "value" && value != null)) element.value = element.__value = value;
		else if (key === "selected" && is_option_element) set_selected(element, value);
		else {
			var name = key;
			if (!preserve_attribute_case) name = normalize_attribute(name);
			var is_default = name === "defaultValue" || name === "defaultChecked";
			if (value == null && !is_custom_element && !is_default) {
				attributes[key] = null;
				if (name === "value" || name === "checked") {
					let input = element;
					const use_default = prev === void 0;
					if (name === "value") {
						let previous = input.defaultValue;
						input.removeAttribute(name);
						input.defaultValue = previous;
						input.value = input.__value = use_default ? previous : null;
					} else {
						let previous = input.defaultChecked;
						input.removeAttribute(name);
						input.defaultChecked = previous;
						input.checked = use_default ? previous : false;
					}
				} else element.removeAttribute(key);
			} else if (is_default || setters.includes(name) && (is_custom_element || typeof value !== "string")) {
				element[name] = value;
				if (name in attributes) attributes[name] = UNINITIALIZED;
			} else if (typeof value !== "function") set_attribute(element, name, value, skip_warning);
		}
	}
	if (is_hydrating_custom_element) set_hydrating(true);
	return current;
}
/**
* @param {Element & ElementCSSInlineStyle} element
* @param {(...expressions: any) => Record<string | symbol, any>} fn
* @param {Array<() => any>} sync
* @param {Array<() => Promise<any>>} async
* @param {Blocker[]} blockers
* @param {string} [css_hash]
* @param {boolean} [should_remove_defaults]
* @param {boolean} [skip_warning]
*/
function attribute_effect(element, fn, sync = [], async = [], blockers = [], css_hash, should_remove_defaults = false, skip_warning = false) {
	flatten(blockers, sync, async, (values) => {
		/** @type {Record<string | symbol, any> | undefined} */
		var prev = void 0;
		/** @type {Record<symbol, Effect>} */
		var effects = {};
		var is_select = element.nodeName === SELECT_TAG;
		var inited = false;
		managed(() => {
			var next = fn(...values.map(get));
			/** @type {Record<string | symbol, any>} */
			var current = set_attributes(element, prev, next, css_hash, should_remove_defaults, skip_warning);
			if (inited && is_select && "value" in next) select_option(element, next.value);
			for (let symbol of Object.getOwnPropertySymbols(effects)) if (!next[symbol]) destroy_effect(effects[symbol]);
			for (let symbol of Object.getOwnPropertySymbols(next)) {
				var n = next[symbol];
				if (symbol.description === "@attach" && (!prev || n !== prev[symbol])) {
					if (effects[symbol]) destroy_effect(effects[symbol]);
					effects[symbol] = branch(() => attach(element, () => n));
				}
				current[symbol] = n;
			}
			prev = current;
		});
		if (is_select) {
			var select = element;
			effect(() => {
				select_option(
					select,
					/** @type {Record<string | symbol, any>} */
					prev.value,
					true
				);
				init_select(select);
			});
		}
		inited = true;
	});
}
/**
*
* @param {Element} element
*/
function get_attributes(element) {
	return element[ATTRIBUTES_CACHE] ??= {
		[IS_CUSTOM_ELEMENT]: element.nodeName.includes("-"),
		[IS_HTML]: element.namespaceURI === NAMESPACE_HTML
	};
}
/** @type {Map<string, string[]>} */
var setters_cache = /* @__PURE__ */ new Map();
/** @param {Element} element */
function get_setters(element) {
	var cache_key = element.getAttribute("is") || element.nodeName;
	var setters = setters_cache.get(cache_key);
	if (setters) return setters;
	setters_cache.set(cache_key, setters = []);
	var descriptors;
	var proto = element;
	var element_proto = Element.prototype;
	while (element_proto !== proto) {
		descriptors = get_descriptors(proto);
		for (var key in descriptors) if (descriptors[key].set && key !== "innerHTML" && key !== "textContent" && key !== "innerText") setters.push(key);
		proto = get_prototype_of(proto);
	}
	return setters;
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/elements/bindings/input.js
/** @import { Batch } from '../../../reactivity/batch.js' */
/**
* @param {HTMLInputElement} input
* @param {() => unknown} get
* @param {(value: unknown) => void} set
* @returns {void}
*/
function bind_value(input, get, set = get) {
	var batches = /* @__PURE__ */ new WeakSet();
	listen_to_event_and_reset_event(input, "input", async (is_reset) => {
		/** @type {any} */
		var value = is_reset ? input.defaultValue : input.value;
		value = is_numberlike_input(input) ? to_number(value) : value;
		set(value);
		if (current_batch !== null) batches.add(current_batch);
		await tick();
		if (value !== (value = get())) {
			var start = input.selectionStart;
			var end = input.selectionEnd;
			var length = input.value.length;
			input.value = value ?? "";
			if (end !== null) {
				var new_length = input.value.length;
				if (start === end && end === length && new_length > length) {
					input.selectionStart = new_length;
					input.selectionEnd = new_length;
				} else {
					input.selectionStart = start;
					input.selectionEnd = Math.min(end, new_length);
				}
			}
		}
	});
	if (hydrating && input.defaultValue !== input.value || untrack(get) == null && input.value) {
		set(is_numberlike_input(input) ? to_number(input.value) : input.value);
		if (current_batch !== null) batches.add(current_batch);
	}
	render_effect(() => {
		var value = get();
		if (input === document.activeElement) {
			var batch = async_mode_flag ? previous_batch : current_batch;
			if (batches.has(batch)) return;
		}
		if (is_numberlike_input(input) && value === to_number(input.value)) return;
		if (input.type === "date" && !value && !input.value) return;
		if (value !== input.value) input.value = value ?? "";
	});
}
/**
* @param {HTMLInputElement} input
*/
function is_numberlike_input(input) {
	var type = input.type;
	return type === "number" || type === "range";
}
/**
* @param {string} value
*/
function to_number(value) {
	return value === "" ? null : +value;
}
var resize_observer_border_box = /* @__PURE__ */ new class ResizeObserverSingleton {
	/** */
	#listeners = /* @__PURE__ */ new WeakMap();
	/** @type {ResizeObserver | undefined} */
	#observer;
	/** @type {ResizeObserverOptions} */
	#options;
	/** @static */
	static entries = /* @__PURE__ */ new WeakMap();
	/** @param {ResizeObserverOptions} options */
	constructor(options) {
		this.#options = options;
	}
	/**
	* @param {Element} element
	* @param {(entry: ResizeObserverEntry) => any} listener
	*/
	observe(element, listener) {
		var listeners = this.#listeners.get(element) || /* @__PURE__ */ new Set();
		listeners.add(listener);
		this.#listeners.set(element, listeners);
		this.#getObserver().observe(element, this.#options);
		return () => {
			var listeners = this.#listeners.get(element);
			listeners.delete(listener);
			if (listeners.size === 0) {
				this.#listeners.delete(element);
				/** @type {ResizeObserver} */ this.#observer.unobserve(element);
			}
		};
	}
	#getObserver() {
		return this.#observer ?? (this.#observer = new ResizeObserver(
			/** @param {any} entries */
			(entries) => {
				for (var entry of entries) {
					ResizeObserverSingleton.entries.set(entry.target, entry);
					for (var listener of this.#listeners.get(entry.target) || []) listener(entry);
				}
			}
		));
	}
}({ box: "border-box" });
/**
* @param {HTMLElement} element
* @param {'clientWidth' | 'clientHeight' | 'offsetWidth' | 'offsetHeight'} type
* @param {(size: number) => void} set
*/
function bind_element_size(element, type, set) {
	var unsub = resize_observer_border_box.observe(element, () => set(element[type]));
	effect(() => {
		untrack(() => set(element[type]));
		return unsub;
	});
}
//#endregion
//#region node_modules/svelte/src/internal/client/dom/elements/bindings/this.js
/** @import { ComponentContext, Effect } from '#client' */
/**
* @param {any} bound_value
* @param {Element} element_or_component
* @returns {boolean}
*/
function is_bound_this(bound_value, element_or_component) {
	return bound_value === element_or_component || bound_value?.[STATE_SYMBOL] === element_or_component;
}
/**
* @param {any} element_or_component
* @param {(value: unknown, ...parts: unknown[]) => void} update
* @param {(...parts: unknown[]) => unknown} get_value
* @param {() => unknown[]} [get_parts] Set if the this binding is used inside an each block,
* 										returns all the parts of the each block context that are used in the expression
* @returns {void}
*/
function bind_this(element_or_component = {}, update, get_value, get_parts) {
	var component_effect = component_context.r;
	var parent = active_effect;
	effect(() => {
		/** @type {unknown[]} */
		var old_parts;
		/** @type {unknown[]} */
		var parts;
		render_effect(() => {
			old_parts = parts;
			parts = get_parts?.() || [];
			untrack(() => {
				if (!is_bound_this(get_value(...parts), element_or_component)) {
					update(element_or_component, ...parts);
					if (old_parts && is_bound_this(get_value(...old_parts), element_or_component)) update(null, ...old_parts);
				}
			});
		});
		return () => {
			let p = parent;
			while (p !== component_effect && p.parent !== null && p.parent.f & 33554432) p = p.parent;
			const teardown = () => {
				if (parts && is_bound_this(get_value(...parts), element_or_component)) update(null, ...parts);
			};
			const original_teardown = p.teardown;
			p.teardown = () => {
				teardown();
				original_teardown?.();
			};
		};
	});
	return element_or_component;
}
//#endregion
//#region node_modules/svelte/src/internal/client/reactivity/props.js
/** @import { Derived, Effect, Source } from './types.js' */
/**
* The proxy handler for rest props (i.e. `const { x, ...rest } = $props()`).
* Is passed the full `$$props` object and excludes the named props.
* @type {ProxyHandler<{ props: Record<string | symbol, unknown>, exclude: Array<string | symbol>, name?: string }>}}
*/
var rest_props_handler = {
	get(target, key) {
		if (target.exclude.includes(key)) return;
		return target.props[key];
	},
	set(target, key) {
		return false;
	},
	getOwnPropertyDescriptor(target, key) {
		if (target.exclude.includes(key)) return;
		if (key in target.props) return {
			enumerable: true,
			configurable: true,
			value: target.props[key]
		};
	},
	has(target, key) {
		if (target.exclude.includes(key)) return false;
		return key in target.props;
	},
	ownKeys(target) {
		return Reflect.ownKeys(target.props).filter((key) => !target.exclude.includes(key));
	}
};
/**
* @param {Record<string, unknown>} props
* @param {string[]} exclude
* @param {string} [name]
* @returns {Record<string, unknown>}
*/
/* @__NO_SIDE_EFFECTS__ */
function rest_props(props, exclude, name) {
	return new Proxy({
		props,
		exclude
	}, rest_props_handler);
}
/**
* The proxy handler for spread props. Handles the incoming array of props
* that looks like `() => { dynamic: props }, { static: prop }, ..` and wraps
* them so that the whole thing is passed to the component as the `$$props` argument.
* @type {ProxyHandler<{ props: Array<Record<string | symbol, unknown> | (() => Record<string | symbol, unknown>)> }>}}
*/
var spread_props_handler = {
	get(target, key) {
		let i = target.props.length;
		while (i--) {
			let p = target.props[i];
			if (is_function(p)) p = p();
			if (typeof p === "object" && p !== null && key in p) return p[key];
		}
	},
	set(target, key, value) {
		let i = target.props.length;
		while (i--) {
			let p = target.props[i];
			if (is_function(p)) p = p();
			const desc = get_descriptor(p, key);
			if (desc && desc.set) {
				desc.set(value);
				return true;
			}
		}
		return false;
	},
	getOwnPropertyDescriptor(target, key) {
		let i = target.props.length;
		while (i--) {
			let p = target.props[i];
			if (is_function(p)) p = p();
			if (typeof p === "object" && p !== null && key in p) {
				const descriptor = get_descriptor(p, key);
				if (descriptor && !descriptor.configurable) descriptor.configurable = true;
				return descriptor;
			}
		}
	},
	has(target, key) {
		if (key === STATE_SYMBOL || key === LEGACY_PROPS) return false;
		for (let p of target.props) {
			if (is_function(p)) p = p();
			if (p != null && key in p) return true;
		}
		return false;
	},
	ownKeys(target) {
		/** @type {Array<string | symbol>} */
		const keys = [];
		for (let p of target.props) {
			if (is_function(p)) p = p();
			if (!p) continue;
			for (const key in p) if (!keys.includes(key)) keys.push(key);
			for (const key of Object.getOwnPropertySymbols(p)) if (!keys.includes(key)) keys.push(key);
		}
		return keys;
	}
};
/**
* @param {Array<Record<string, unknown> | (() => Record<string, unknown>)>} props
* @returns {any}
*/
function spread_props(...props) {
	return new Proxy({ props }, spread_props_handler);
}
/**
* This function is responsible for synchronizing a possibly bound prop with the inner component state.
* It is used whenever the compiler sees that the component writes to the prop, or when it has a default prop_value.
* @template V
* @param {Record<string, unknown>} props
* @param {string} key
* @param {number} flags
* @param {V | (() => V)} [fallback]
* @returns {(() => V | ((arg: V) => V) | ((arg: V, mutation: boolean) => V))}
*/
function prop(props, key, flags, fallback) {
	var runes = !legacy_mode_flag || (flags & 2) !== 0;
	var bindable = (flags & 8) !== 0;
	var lazy = (flags & 16) !== 0;
	var fallback_value = fallback;
	var fallback_dirty = true;
	var fallback_signal = void 0;
	var get_fallback = () => {
		if (lazy && runes) {
			fallback_signal ??= /* @__PURE__ */ derived(fallback);
			return get(fallback_signal);
		}
		if (fallback_dirty) {
			fallback_dirty = false;
			fallback_value = lazy ? untrack(fallback) : fallback;
		}
		return fallback_value;
	};
	/** @type {((v: V) => void) | undefined} */
	let setter;
	if (bindable) {
		var is_entry_props = STATE_SYMBOL in props || LEGACY_PROPS in props;
		setter = get_descriptor(props, key)?.set ?? (is_entry_props && key in props ? (v) => props[key] = v : void 0);
	}
	/** @type {V} */
	var initial_value;
	var is_store_sub = false;
	if (bindable) [initial_value, is_store_sub] = capture_store_binding(() => props[key]);
	else initial_value = props[key];
	if (initial_value === void 0 && fallback !== void 0) {
		initial_value = get_fallback();
		if (setter) {
			if (runes) props_invalid_value(key);
			setter(initial_value);
		}
	}
	/** @type {() => V} */
	var getter;
	if (runes) getter = () => {
		var value = props[key];
		if (value === void 0) return get_fallback();
		fallback_dirty = true;
		return value;
	};
	else getter = () => {
		var value = props[key];
		if (value !== void 0) fallback_value = void 0;
		return value === void 0 ? fallback_value : value;
	};
	if (runes && (flags & 4) === 0) return getter;
	if (setter) {
		var legacy_parent = props.$$legacy;
		return (function(value, mutation) {
			if (arguments.length > 0) {
				if (!runes || !mutation || legacy_parent || is_store_sub)
 /** @type {Function} */ setter(mutation ? getter() : value);
				return value;
			}
			return getter();
		});
	}
	var overridden = false;
	var d = ((flags & 1) !== 0 ? derived : derived_safe_equal)(() => {
		overridden = false;
		return getter();
	});
	if (bindable) get(d);
	var parent_effect = active_effect;
	return (function(value, mutation) {
		if (arguments.length > 0) {
			const new_value = mutation ? get(d) : runes && bindable ? proxy(value) : value;
			set(d, new_value);
			overridden = true;
			if (fallback_value !== void 0) fallback_value = new_value;
			return value;
		}
		if (is_destroying_effect && overridden || (parent_effect.f & 16384) !== 0) return d.v;
		return get(d);
	});
}
if (typeof HTMLElement === "function");
/**
* `onMount`, like [`$effect`](https://svelte.dev/docs/svelte/$effect), schedules a function to run as soon as the component has been mounted to the DOM.
* Unlike `$effect`, the provided function only runs once.
*
* It must be called during the component's initialisation (but doesn't need to live _inside_ the component;
* it can be called from an external module). If a function is returned _synchronously_ from `onMount`,
* it will be called when the component is unmounted.
*
* `onMount` functions do not run during [server-side rendering](https://svelte.dev/docs/svelte/svelte-server#render).
*
* @template T
* @param {() => NotFunction<T> | Promise<NotFunction<T>> | (() => any)} fn
* @returns {void}
*/
function onMount(fn) {
	if (component_context === null) lifecycle_outside_component("onMount");
	if (legacy_mode_flag && component_context.l !== null) init_update_callbacks(component_context).m.push(fn);
	else user_effect(() => {
		const cleanup = untrack(fn);
		if (typeof cleanup === "function") return cleanup;
	});
}
/**
* Legacy-mode: Init callbacks object for onMount/beforeUpdate/afterUpdate
* @param {ComponentContext} context
*/
function init_update_callbacks(context) {
	var l = context.l;
	return l.u ??= {
		a: [],
		b: [],
		m: []
	};
}
//#endregion
//#region node_modules/svelte/src/internal/disclose-version.js
if (typeof window !== "undefined") ((window.__svelte ??= {}).v ??= /* @__PURE__ */ new Set()).add("5");
//#endregion
//#region node_modules/dexie/import-wrapper-prod.mjs
var import_dexie_min = /* @__PURE__ */ __toESM((/* @__PURE__ */ __commonJSMin(((exports, module) => {
	((e, t) => {
		"object" == typeof exports && "undefined" != typeof module ? module.exports = t() : "function" == typeof define && define.amd ? define(t) : (e = "undefined" != typeof globalThis ? globalThis : e || self).Dexie = t();
	})(exports, function() {
		var B = function(e, t) {
			return (B = Object.setPrototypeOf || ({ __proto__: [] } instanceof Array ? function(e, t) {
				e.__proto__ = t;
			} : function(e, t) {
				for (var n in t) Object.prototype.hasOwnProperty.call(t, n) && (e[n] = t[n]);
			}))(e, t);
		};
		var _ = function() {
			return (_ = Object.assign || function(e) {
				for (var t, n = 1, r = arguments.length; n < r; n++) for (var o in t = arguments[n]) Object.prototype.hasOwnProperty.call(t, o) && (e[o] = t[o]);
				return e;
			}).apply(this, arguments);
		};
		function R(e, t, n) {
			if (n || 2 === arguments.length) for (var r, o = 0, i = t.length; o < i; o++) !r && o in t || ((r = r || Array.prototype.slice.call(t, 0, o))[o] = t[o]);
			return e.concat(r || Array.prototype.slice.call(t));
		}
		var f = "undefined" != typeof globalThis ? globalThis : "undefined" != typeof self ? self : "undefined" != typeof window ? window : global, O = Object.keys, x = Array.isArray;
		function a(t, n) {
			return "object" == typeof n && O(n).forEach(function(e) {
				t[e] = n[e];
			}), t;
		}
		"undefined" == typeof Promise || f.Promise || (f.Promise = Promise);
		var F = Object.getPrototypeOf, N = {}.hasOwnProperty;
		function m(e, t) {
			return N.call(e, t);
		}
		function M(t, n) {
			"function" == typeof n && (n = n(F(t))), ("undefined" == typeof Reflect ? O : Reflect.ownKeys)(n).forEach(function(e) {
				u(t, e, n[e]);
			});
		}
		var L = Object.defineProperty;
		function u(e, t, n, r) {
			L(e, t, a(n && m(n, "get") && "function" == typeof n.get ? {
				get: n.get,
				set: n.set,
				configurable: !0
			} : {
				value: n,
				configurable: !0,
				writable: !0
			}, r));
		}
		function U(t) {
			return { from: function(e) {
				return t.prototype = Object.create(e.prototype), u(t.prototype, "constructor", t), { extend: M.bind(null, t.prototype) };
			} };
		}
		var z = Object.getOwnPropertyDescriptor;
		var V = [].slice;
		function W(e, t, n) {
			return V.call(e, t, n);
		}
		function Y(e, t) {
			return t(e);
		}
		function $(e) {
			if (!e) throw new Error("Assertion Failed");
		}
		function Q(e) {
			f.setImmediate ? setImmediate(e) : setTimeout(e, 0);
		}
		function c(e, t) {
			if ("string" == typeof t && m(e, t)) return e[t];
			if (!t) return e;
			if ("string" != typeof t) {
				for (var n = [], r = 0, o = t.length; r < o; ++r) {
					var i = c(e, t[r]);
					n.push(i);
				}
				return n;
			}
			var a, u = t.indexOf(".");
			return -1 === u || null == (a = e[t.substr(0, u)]) ? void 0 : c(a, t.substr(u + 1));
		}
		function b(e, t, n) {
			if (e && void 0 !== t && !("isFrozen" in Object && Object.isFrozen(e))) if ("string" != typeof t && "length" in t) {
				$("string" != typeof n && "length" in n);
				for (var r = 0, o = t.length; r < o; ++r) b(e, t[r], n[r]);
			} else {
				var i, a, u = t.indexOf(".");
				-1 !== u ? (i = t.substr(0, u), "" === (u = t.substr(u + 1)) ? void 0 === n ? x(e) && !isNaN(parseInt(i)) ? e.splice(i, 1) : delete e[i] : e[i] = n : b(a = (a = e[i]) && m(e, i) ? a : e[i] = {}, u, n)) : void 0 === n ? x(e) && !isNaN(parseInt(t)) ? e.splice(t, 1) : delete e[t] : e[t] = n;
			}
		}
		function G(e) {
			var t, n = {};
			for (t in e) m(e, t) && (n[t] = e[t]);
			return n;
		}
		var X = [].concat;
		function H(e) {
			return X.apply([], e);
		}
		var e = "BigUint64Array,BigInt64Array,Array,Boolean,String,Date,RegExp,Blob,File,FileList,FileSystemFileHandle,FileSystemDirectoryHandle,ArrayBuffer,DataView,Uint8ClampedArray,ImageBitmap,ImageData,Map,Set,CryptoKey".split(",").concat(H([
			8,
			16,
			32,
			64
		].map(function(t) {
			return [
				"Int",
				"Uint",
				"Float"
			].map(function(e) {
				return e + t + "Array";
			});
		}))).filter(function(e) {
			return f[e];
		}), J = new Set(e.map(function(e) {
			return f[e];
		}));
		var Z = null;
		function ee(e) {
			Z = /* @__PURE__ */ new WeakMap();
			e = function e(t) {
				if (!t || "object" != typeof t) return t;
				var n = Z.get(t);
				if (n) return n;
				if (x(t)) {
					n = [], Z.set(t, n);
					for (var r = 0, o = t.length; r < o; ++r) n.push(e(t[r]));
				} else if (J.has(t.constructor)) n = t;
				else {
					var i, a = F(t);
					for (i in n = a === Object.prototype ? {} : Object.create(a), Z.set(t, n), t) m(t, i) && (n[i] = e(t[i]));
				}
				return n;
			}(e);
			return Z = null, e;
		}
		var te = {}.toString;
		function ne(e) {
			return te.call(e).slice(8, -1);
		}
		var re = "undefined" != typeof Symbol ? Symbol.iterator : "@@iterator", oe = "symbol" == typeof re ? function(e) {
			var t;
			return null != e && (t = e[re]) && t.apply(e);
		} : function() {
			return null;
		};
		function ie(e, t) {
			t = e.indexOf(t);
			0 <= t && e.splice(t, 1);
		}
		var ae = {};
		function n(e) {
			var t, n, r, o;
			if (1 === arguments.length) {
				if (x(e)) return e.slice();
				if (this === ae && "string" == typeof e) return [e];
				if (o = oe(e)) for (n = []; !(r = o.next()).done;) n.push(r.value);
				else {
					if (null == e) return [e];
					if ("number" != typeof (t = e.length)) return [e];
					for (n = new Array(t); t--;) n[t] = e[t];
				}
			} else for (t = arguments.length, n = new Array(t); t--;) n[t] = arguments[t];
			return n;
		}
		var ue = "undefined" != typeof Symbol ? function(e) {
			return "AsyncFunction" === e[Symbol.toStringTag];
		} : function() {
			return !1;
		}, e = [
			"Unknown",
			"Constraint",
			"Data",
			"TransactionInactive",
			"ReadOnly",
			"Version",
			"NotFound",
			"InvalidState",
			"InvalidAccess",
			"Abort",
			"Timeout",
			"QuotaExceeded",
			"Syntax",
			"DataClone"
		], t = [
			"Modify",
			"Bulk",
			"OpenFailed",
			"VersionChange",
			"Schema",
			"Upgrade",
			"InvalidTable",
			"MissingAPI",
			"NoSuchDatabase",
			"InvalidArgument",
			"SubTransaction",
			"Unsupported",
			"Internal",
			"DatabaseClosed",
			"PrematureCommit",
			"ForeignAwait"
		].concat(e), se = {
			VersionChanged: "Database version changed by other database connection",
			DatabaseClosed: "Database has been closed",
			Abort: "Transaction aborted",
			TransactionInactive: "Transaction has already completed or failed",
			MissingAPI: "IndexedDB API missing. Please visit https://tinyurl.com/y2uuvskb"
		};
		function ce(e, t) {
			this.name = e, this.message = t;
		}
		function le(e, t) {
			return e + ". Errors: " + Object.keys(t).map(function(e) {
				return t[e].toString();
			}).filter(function(e, t, n) {
				return n.indexOf(e) === t;
			}).join("\n");
		}
		function fe(e, t, n, r) {
			this.failures = t, this.failedKeys = r, this.successCount = n, this.message = le(e, t);
		}
		function he(e, t) {
			this.name = "BulkError", this.failures = Object.keys(t).map(function(e) {
				return t[e];
			}), this.failuresByPos = t, this.message = le(e, this.failures);
		}
		U(ce).from(Error).extend({ toString: function() {
			return this.name + ": " + this.message;
		} }), U(fe).from(ce), U(he).from(ce);
		var de = t.reduce(function(e, t) {
			return e[t] = t + "Error", e;
		}, {}), pe = ce, k = t.reduce(function(e, n) {
			var r = n + "Error";
			function t(e, t) {
				this.name = r, e ? "string" == typeof e ? (this.message = "".concat(e).concat(t ? "\n " + t : ""), this.inner = t || null) : "object" == typeof e && (this.message = "".concat(e.name, " ").concat(e.message), this.inner = e) : (this.message = se[n] || r, this.inner = null);
			}
			return U(t).from(pe), e[n] = t, e;
		}, {}), ye = (k.Syntax = SyntaxError, k.Type = TypeError, k.Range = RangeError, e.reduce(function(e, t) {
			return e[t + "Error"] = k[t], e;
		}, {}));
		e = t.reduce(function(e, t) {
			return -1 === [
				"Syntax",
				"Type",
				"Range"
			].indexOf(t) && (e[t + "Error"] = k[t]), e;
		}, {});
		function g() {}
		function ve(e) {
			return e;
		}
		function me(t, n) {
			return null == t || t === ve ? n : function(e) {
				return n(t(e));
			};
		}
		function be(e, t) {
			return function() {
				e.apply(this, arguments), t.apply(this, arguments);
			};
		}
		function ge(o, i) {
			return o === g ? i : function() {
				var e = o.apply(this, arguments), t = (void 0 !== e && (arguments[0] = e), this.onsuccess), n = this.onerror, r = (this.onsuccess = null, this.onerror = null, i.apply(this, arguments));
				return t && (this.onsuccess = this.onsuccess ? be(t, this.onsuccess) : t), n && (this.onerror = this.onerror ? be(n, this.onerror) : n), void 0 !== r ? r : e;
			};
		}
		function we(n, r) {
			return n === g ? r : function() {
				n.apply(this, arguments);
				var e = this.onsuccess, t = this.onerror;
				this.onsuccess = this.onerror = null, r.apply(this, arguments), e && (this.onsuccess = this.onsuccess ? be(e, this.onsuccess) : e), t && (this.onerror = this.onerror ? be(t, this.onerror) : t);
			};
		}
		function _e(o, i) {
			return o === g ? i : function(e) {
				var t = o.apply(this, arguments), e = (a(e, t), this.onsuccess), n = this.onerror, r = (this.onsuccess = null, this.onerror = null, i.apply(this, arguments));
				return e && (this.onsuccess = this.onsuccess ? be(e, this.onsuccess) : e), n && (this.onerror = this.onerror ? be(n, this.onerror) : n), void 0 === t ? void 0 === r ? void 0 : r : a(t, r);
			};
		}
		function xe(e, t) {
			return e === g ? t : function() {
				return !1 !== t.apply(this, arguments) && e.apply(this, arguments);
			};
		}
		function ke(o, i) {
			return o === g ? i : function() {
				var e = o.apply(this, arguments);
				if (e && "function" == typeof e.then) {
					for (var t = this, n = arguments.length, r = new Array(n); n--;) r[n] = arguments[n];
					return e.then(function() {
						return i.apply(t, r);
					});
				}
				return i.apply(this, arguments);
			};
		}
		e.ModifyError = fe, e.DexieError = ce, e.BulkError = he;
		var l = "undefined" != typeof location && /^(http|https):\/\/(localhost|127\.0\.0\.1)/.test(location.href);
		function Oe(e) {
			l = e;
		}
		var Pe = {}, Ke = 100, Ee = "undefined" == typeof Promise ? [] : (t = Promise.resolve(), "undefined" != typeof crypto && crypto.subtle ? [
			Ee = crypto.subtle.digest("SHA-512", new Uint8Array([0])),
			F(Ee),
			t
		] : [
			t,
			F(t),
			t
		]), t = Ee[0], Se = Ee[1], Se = Se && Se.then, Ae = t && t.constructor, Ce = !!Ee[2];
		var je = function(e, t) {
			Re.push([e, t]), Ie && (queueMicrotask(Ye), Ie = !1);
		}, Te = !0, Ie = !0, qe = [], De = [], Be = ve, s = {
			id: "global",
			global: !0,
			ref: 0,
			unhandleds: [],
			onunhandled: g,
			pgp: !1,
			env: {},
			finalize: g
		}, P = s, Re = [], Fe = 0, Ne = [];
		function K(e) {
			if ("object" != typeof this) throw new TypeError("Promises must be constructed via new");
			this._listeners = [], this._lib = !1;
			var t = this._PSD = P;
			if ("function" != typeof e) {
				if (e !== Pe) throw new TypeError("Not a function");
				this._state = arguments[1], this._value = arguments[2], !1 === this._state && Ue(this, this._value);
			} else this._state = null, this._value = null, ++t.ref, function t(r, e) {
				try {
					e(function(n) {
						if (null === r._state) {
							if (n === r) throw new TypeError("A promise cannot be resolved with itself.");
							var e = r._lib && $e();
							n && "function" == typeof n.then ? t(r, function(e, t) {
								n instanceof K ? n._then(e, t) : n.then(e, t);
							}) : (r._state = !0, r._value = n, ze(r)), e && Qe();
						}
					}, Ue.bind(null, r));
				} catch (e) {
					Ue(r, e);
				}
			}(this, e);
		}
		var Me = {
			get: function() {
				var u = P, t = et;
				function e(n, r) {
					var o = this, i = !u.global && (u !== P || t !== et), a = i && !w(), e = new K(function(e, t) {
						Ve(o, new Le(ut(n, u, i, a), ut(r, u, i, a), e, t, u));
					});
					return this._consoleTask && (e._consoleTask = this._consoleTask), e;
				}
				return e.prototype = Pe, e;
			},
			set: function(e) {
				u(this, "then", e && e.prototype === Pe ? Me : {
					get: function() {
						return e;
					},
					set: Me.set
				});
			}
		};
		function Le(e, t, n, r, o) {
			this.onFulfilled = "function" == typeof e ? e : null, this.onRejected = "function" == typeof t ? t : null, this.resolve = n, this.reject = r, this.psd = o;
		}
		function Ue(e, t) {
			var n, r;
			De.push(t), null === e._state && (n = e._lib && $e(), t = Be(t), e._state = !1, e._value = t, r = e, qe.some(function(e) {
				return e._value === r._value;
			}) || qe.push(r), ze(e), n) && Qe();
		}
		function ze(e) {
			var t = e._listeners;
			e._listeners = [];
			for (var n = 0, r = t.length; n < r; ++n) Ve(e, t[n]);
			var o = e._PSD;
			--o.ref || o.finalize(), 0 === Fe && (++Fe, je(function() {
				0 == --Fe && Ge();
			}, []));
		}
		function Ve(e, t) {
			if (null === e._state) e._listeners.push(t);
			else {
				var n = e._state ? t.onFulfilled : t.onRejected;
				if (null === n) return (e._state ? t.resolve : t.reject)(e._value);
				++t.psd.ref, ++Fe, je(We, [
					n,
					e,
					t
				]);
			}
		}
		function We(e, t, n) {
			try {
				var r, o = t._value;
				!t._state && De.length && (De = []), r = l && t._consoleTask ? t._consoleTask.run(function() {
					return e(o);
				}) : e(o), t._state || -1 !== De.indexOf(o) || ((e) => {
					for (var t = qe.length; t;) if (qe[--t]._value === e._value) return qe.splice(t, 1);
				})(t), n.resolve(r);
			} catch (e) {
				n.reject(e);
			} finally {
				0 == --Fe && Ge(), --n.psd.ref || n.psd.finalize();
			}
		}
		function Ye() {
			at(s, function() {
				$e() && Qe();
			});
		}
		function $e() {
			var e = Te;
			return Ie = Te = !1, e;
		}
		function Qe() {
			var e, t, n;
			do
				for (; 0 < Re.length;) for (e = Re, Re = [], n = e.length, t = 0; t < n; ++t) {
					var r = e[t];
					r[0].apply(null, r[1]);
				}
			while (0 < Re.length);
			Ie = Te = !0;
		}
		function Ge() {
			for (var e = qe, t = (qe = [], e.forEach(function(e) {
				e._PSD.onunhandled.call(null, e._value, e);
			}), Ne.slice(0)), n = t.length; n;) t[--n]();
		}
		function Xe(e) {
			return new K(Pe, !1, e);
		}
		function E(n, r) {
			var o = P;
			return function() {
				var e = $e(), t = P;
				try {
					return h(o, !0), n.apply(this, arguments);
				} catch (e) {
					r && r(e);
				} finally {
					h(t, !1), e && Qe();
				}
			};
		}
		M(K.prototype, {
			then: Me,
			_then: function(e, t) {
				Ve(this, new Le(null, null, e, t, P));
			},
			catch: function(e) {
				var t, n;
				return 1 === arguments.length ? this.then(null, e) : (t = e, n = arguments[1], "function" == typeof t ? this.then(null, function(e) {
					return (e instanceof t ? n : Xe)(e);
				}) : this.then(null, function(e) {
					return (e && e.name === t ? n : Xe)(e);
				}));
			},
			finally: function(t) {
				return this.then(function(e) {
					return K.resolve(t()).then(function() {
						return e;
					});
				}, function(e) {
					return K.resolve(t()).then(function() {
						return Xe(e);
					});
				});
			},
			timeout: function(r, o) {
				var i = this;
				return r < Infinity ? new K(function(e, t) {
					var n = setTimeout(function() {
						return t(new k.Timeout(o));
					}, r);
					i.then(e, t).finally(clearTimeout.bind(null, n));
				}) : this;
			}
		}), "undefined" != typeof Symbol && Symbol.toStringTag && u(K.prototype, Symbol.toStringTag, "Dexie.Promise"), s.env = it(), M(K, {
			all: function() {
				var i = n.apply(null, arguments).map(rt);
				return new K(function(n, r) {
					0 === i.length && n([]);
					var o = i.length;
					i.forEach(function(e, t) {
						return K.resolve(e).then(function(e) {
							i[t] = e, --o || n(i);
						}, r);
					});
				});
			},
			resolve: function(n) {
				return n instanceof K ? n : n && "function" == typeof n.then ? new K(function(e, t) {
					n.then(e, t);
				}) : new K(Pe, !0, n);
			},
			reject: Xe,
			race: function() {
				var e = n.apply(null, arguments).map(rt);
				return new K(function(t, n) {
					e.map(function(e) {
						return K.resolve(e).then(t, n);
					});
				});
			},
			PSD: {
				get: function() {
					return P;
				},
				set: function(e) {
					return P = e;
				}
			},
			totalEchoes: { get: function() {
				return et;
			} },
			newPSD: v,
			usePSD: at,
			scheduler: {
				get: function() {
					return je;
				},
				set: function(e) {
					je = e;
				}
			},
			rejectionMapper: {
				get: function() {
					return Be;
				},
				set: function(e) {
					Be = e;
				}
			},
			follow: function(o, n) {
				return new K(function(e, t) {
					return v(function(n, r) {
						var e = P;
						e.unhandleds = [], e.onunhandled = r, e.finalize = be(function() {
							var t, e = this;
							t = function() {
								0 === e.unhandleds.length ? n() : r(e.unhandleds[0]);
							}, Ne.push(function e() {
								t(), Ne.splice(Ne.indexOf(e), 1);
							}), ++Fe, je(function() {
								0 == --Fe && Ge();
							}, []);
						}, e.finalize), o();
					}, n, e, t);
				});
			}
		}), Ae && (Ae.allSettled && u(K, "allSettled", function() {
			var e = n.apply(null, arguments).map(rt);
			return new K(function(n) {
				0 === e.length && n([]);
				var r = e.length, o = new Array(r);
				e.forEach(function(e, t) {
					return K.resolve(e).then(function(e) {
						return o[t] = {
							status: "fulfilled",
							value: e
						};
					}, function(e) {
						return o[t] = {
							status: "rejected",
							reason: e
						};
					}).then(function() {
						return --r || n(o);
					});
				});
			});
		}), Ae.any && "undefined" != typeof AggregateError && u(K, "any", function() {
			var e = n.apply(null, arguments).map(rt);
			return new K(function(n, r) {
				0 === e.length && r(/* @__PURE__ */ new AggregateError([]));
				var o = e.length, i = new Array(o);
				e.forEach(function(e, t) {
					return K.resolve(e).then(function(e) {
						return n(e);
					}, function(e) {
						i[t] = e, --o || r(new AggregateError(i));
					});
				});
			});
		}), Ae.withResolvers) && (K.withResolvers = Ae.withResolvers);
		var i = {
			awaits: 0,
			echoes: 0,
			id: 0
		}, He = 0, Je = [], Ze = 0, et = 0, tt = 0;
		function v(e, t, n, r) {
			var o = P, i = Object.create(o), t = (i.parent = o, i.ref = 0, i.global = !1, i.id = ++tt, s.env, i.env = Ce ? {
				Promise: K,
				PromiseProp: {
					value: K,
					configurable: !0,
					writable: !0
				},
				all: K.all,
				race: K.race,
				allSettled: K.allSettled,
				any: K.any,
				resolve: K.resolve,
				reject: K.reject
			} : {}, t && a(i, t), ++o.ref, i.finalize = function() {
				--this.parent.ref || this.parent.finalize();
			}, at(i, e, n, r));
			return 0 === i.ref && i.finalize(), t;
		}
		function nt() {
			return i.id || (i.id = ++He), ++i.awaits, i.echoes += Ke, i.id;
		}
		function w() {
			return !!i.awaits && (0 == --i.awaits && (i.id = 0), i.echoes = i.awaits * Ke, !0);
		}
		function rt(e) {
			return i.echoes && e && e.constructor === Ae ? (nt(), e.then(function(e) {
				return w(), e;
			}, function(e) {
				return w(), S(e);
			})) : e;
		}
		function ot() {
			var e = Je[Je.length - 1];
			Je.pop(), h(e, !1);
		}
		function h(e, t) {
			var n, r, o = P;
			(t ? !i.echoes || Ze++ && e === P : !Ze || --Ze && e === P) || queueMicrotask(t ? function(e) {
				++et, i.echoes && 0 != --i.echoes || (i.echoes = i.awaits = i.id = 0), Je.push(P), h(e, !0);
			}.bind(null, e) : ot), e !== P && (P = e, o === s && (s.env = it()), Ce) && (n = s.env.Promise, r = e.env, o.global || e.global) && (Object.defineProperty(f, "Promise", r.PromiseProp), n.all = r.all, n.race = r.race, n.resolve = r.resolve, n.reject = r.reject, r.allSettled && (n.allSettled = r.allSettled), r.any) && (n.any = r.any);
		}
		function it() {
			var e = f.Promise;
			return Ce ? {
				Promise: e,
				PromiseProp: Object.getOwnPropertyDescriptor(f, "Promise"),
				all: e.all,
				race: e.race,
				allSettled: e.allSettled,
				any: e.any,
				resolve: e.resolve,
				reject: e.reject
			} : {};
		}
		function at(e, t, n, r, o) {
			var i = P;
			try {
				return h(e, !0), t(n, r, o);
			} finally {
				h(i, !1);
			}
		}
		function ut(t, n, r, o) {
			return "function" != typeof t ? t : function() {
				var e = P;
				r && nt(), h(n, !0);
				try {
					return t.apply(this, arguments);
				} finally {
					h(e, !1), o && queueMicrotask(w);
				}
			};
		}
		function st(e) {
			Promise === Ae && 0 === i.echoes ? 0 === Ze ? e() : enqueueNativeMicroTask(e) : setTimeout(e, 0);
		}
		-1 === ("" + Se).indexOf("[native code]") && (nt = w = g);
		var S = K.reject;
		var ct = String.fromCharCode(65535), A = "Invalid key provided. Keys must be of type string, number, Date or Array<string | number | Date>.", lt = "String expected.", ft = "__dbnames", ht = "readonly", dt = "readwrite";
		function pt(e, t) {
			return e ? t ? function() {
				return e.apply(this, arguments) && t.apply(this, arguments);
			} : e : t;
		}
		var yt = {
			type: 3,
			lower: -Infinity,
			lowerOpen: !1,
			upper: [[]],
			upperOpen: !1
		};
		function vt(t) {
			return "string" != typeof t || /\./.test(t) ? function(e) {
				return e;
			} : function(e) {
				return void 0 === e[t] && t in e && delete (e = ee(e))[t], e;
			};
		}
		function mt() {
			throw k.Type("Entity instances must never be new:ed. Instances are generated by the framework bypassing the constructor.");
		}
		function C(e, t) {
			try {
				var n = bt(e), r = bt(t);
				if (n !== r) return "Array" === n ? 1 : "Array" === r ? -1 : "binary" === n ? 1 : "binary" === r ? -1 : "string" === n ? 1 : "string" === r ? -1 : "Date" === n ? 1 : "Date" !== r ? NaN : -1;
				switch (n) {
					case "number":
					case "Date":
					case "string": return t < e ? 1 : e < t ? -1 : 0;
					case "binary":
						for (var o = gt(e), i = gt(t), a = o.length, u = i.length, s = a < u ? a : u, c = 0; c < s; ++c) if (o[c] !== i[c]) return o[c] < i[c] ? -1 : 1;
						return a === u ? 0 : a < u ? -1 : 1;
					case "Array":
						for (var l = e, f = t, h = l.length, d = f.length, p = h < d ? h : d, y = 0; y < p; ++y) {
							var v = C(l[y], f[y]);
							if (0 !== v) return v;
						}
						return h === d ? 0 : h < d ? -1 : 1;
				}
			} catch (e) {}
			return NaN;
		}
		function bt(e) {
			var t = typeof e;
			return "object" == t && (ArrayBuffer.isView(e) || "ArrayBuffer" === (t = ne(e))) ? "binary" : t;
		}
		function gt(e) {
			return e instanceof Uint8Array ? e : ArrayBuffer.isView(e) ? new Uint8Array(e.buffer, e.byteOffset, e.byteLength) : new Uint8Array(e);
		}
		function wt(t, n, r) {
			var e = t.schema.yProps;
			return e ? (n && 0 < r.numFailures && (n = n.filter(function(e, t) {
				return !r.failures[t];
			})), Promise.all(e.map(function(e) {
				e = e.updatesTable;
				return n ? t.db.table(e).where("k").anyOf(n).delete() : t.db.table(e).clear();
			})).then(function() {
				return r;
			})) : r;
		}
		xt.prototype.execute = function(e) {
			var t = this["@@propmod"];
			if (void 0 !== t.add) {
				var n = t.add;
				if (x(n)) return R(R([], x(e) ? e : [], !0), n, !0).sort();
				if ("number" == typeof n) return (Number(e) || 0) + n;
				if ("bigint" == typeof n) try {
					return BigInt(e) + n;
				} catch (e) {
					return BigInt(0) + n;
				}
				throw new TypeError("Invalid term ".concat(n));
			}
			if (void 0 !== t.remove) {
				var r = t.remove;
				if (x(r)) return x(e) ? e.filter(function(e) {
					return !r.includes(e);
				}).sort() : [];
				if ("number" == typeof r) return Number(e) - r;
				if ("bigint" == typeof r) try {
					return BigInt(e) - r;
				} catch (e) {
					return BigInt(0) - r;
				}
				throw new TypeError("Invalid subtrahend ".concat(r));
			}
			n = null == (n = t.replacePrefix) ? void 0 : n[0];
			return n && "string" == typeof e && e.startsWith(n) ? t.replacePrefix[1] + e.substring(n.length) : e;
		};
		var _t = xt;
		function xt(e) {
			this["@@propmod"] = e;
		}
		function kt(e, t) {
			for (var n = O(t), r = n.length, o = !1, i = 0; i < r; ++i) {
				var a = n[i], u = t[a], s = c(e, a);
				u instanceof _t ? (b(e, a, u.execute(s)), o = !0) : s !== u && (b(e, a, u), o = !0);
			}
			return o;
		}
		r.prototype._trans = function(e, r, t) {
			var n = this._tx || P.trans, o = this.name, i = l && "undefined" != typeof console && console.createTask && console.createTask("Dexie: ".concat("readonly" === e ? "read" : "write", " ").concat(this.name));
			function a(e, t, n) {
				if (n.schema[o]) return r(n.idbtrans, n);
				throw new k.NotFound("Table " + o + " not part of transaction");
			}
			var u = $e();
			try {
				var s = n && n.db._novip === this.db._novip ? n === P.trans ? n._promise(e, a, t) : v(function() {
					return n._promise(e, a, t);
				}, {
					trans: n,
					transless: P.transless || P
				}) : function t(n, r, o, i) {
					if (n.idbdb && (n._state.openComplete || P.letThrough || n._vip)) {
						var a = n._createTransaction(r, o, n._dbSchema);
						try {
							a.create(), n._state.PR1398_maxLoop = 3;
						} catch (e) {
							return e.name === de.InvalidState && n.isOpen() && 0 < --n._state.PR1398_maxLoop ? (console.warn("Dexie: Need to reopen db"), n.close({ disableAutoOpen: !1 }), n.open().then(function() {
								return t(n, r, o, i);
							})) : S(e);
						}
						return a._promise(r, function(e, t) {
							return v(function() {
								return P.trans = a, i(e, t, a);
							});
						}).then(function(e) {
							if ("readwrite" === r) try {
								a.idbtrans.commit();
							} catch (e) {}
							return "readonly" === r ? e : a._completion.then(function() {
								return e;
							});
						});
					}
					if (n._state.openComplete) return S(new k.DatabaseClosed(n._state.dbOpenError));
					if (!n._state.isBeingOpened) {
						if (!n._state.autoOpen) return S(new k.DatabaseClosed());
						n.open().catch(g);
					}
					return n._state.dbReadyPromise.then(function() {
						return t(n, r, o, i);
					});
				}(this.db, e, [this.name], a);
				return i && (s._consoleTask = i, s = s.catch(function(e) {
					return console.trace(e), S(e);
				})), s;
			} finally {
				u && Qe();
			}
		}, r.prototype.get = function(t, e) {
			var n = this;
			return t && t.constructor === Object ? this.where(t).first(e) : null == t ? S(new k.Type("Invalid argument to Table.get()")) : this._trans("readonly", function(e) {
				return n.core.get({
					trans: e,
					key: t
				}).then(function(e) {
					return n.hook.reading.fire(e);
				});
			}).then(e);
		}, r.prototype.where = function(i) {
			if ("string" == typeof i) return new this.db.WhereClause(this, i);
			if (x(i)) return new this.db.WhereClause(this, "[".concat(i.join("+"), "]"));
			var n = O(i);
			if (1 === n.length) return this.where(n[0]).equals(i[n[0]]);
			var e = this.schema.indexes.concat(this.schema.primKey).filter(function(t) {
				if (t.compound && n.every(function(e) {
					return 0 <= t.keyPath.indexOf(e);
				})) {
					for (var e = 0; e < n.length; ++e) if (-1 === n.indexOf(t.keyPath[e])) return !1;
					return !0;
				}
				return !1;
			}).sort(function(e, t) {
				return e.keyPath.length - t.keyPath.length;
			})[0];
			if (e && this.db._maxKey !== ct) return t = e.keyPath.slice(0, n.length), this.where(t).equals(t.map(function(e) {
				return i[e];
			}));
			!e && l && console.warn("The query ".concat(JSON.stringify(i), " on ").concat(this.name, " would benefit from a ") + "compound index [".concat(n.join("+"), "]"));
			var a = this.schema.idxByName;
			function u(e, t) {
				return 0 === C(e, t);
			}
			var t = n.reduce(function(e, t) {
				var n = e[0], e = e[1], r = a[t], o = i[t];
				return [n || r, n || !r ? pt(e, r && r.multi ? function(e) {
					e = c(e, t);
					return x(e) && e.some(function(e) {
						return u(o, e);
					});
				} : function(e) {
					return u(o, c(e, t));
				}) : e];
			}, [null, null]), r = t[0], t = t[1];
			return r ? this.where(r.name).equals(i[r.keyPath]).filter(t) : e ? this.filter(t) : this.where(n).equals("");
		}, r.prototype.filter = function(e) {
			return this.toCollection().and(e);
		}, r.prototype.count = function(e) {
			return this.toCollection().count(e);
		}, r.prototype.offset = function(e) {
			return this.toCollection().offset(e);
		}, r.prototype.limit = function(e) {
			return this.toCollection().limit(e);
		}, r.prototype.each = function(e) {
			return this.toCollection().each(e);
		}, r.prototype.toArray = function(e) {
			return this.toCollection().toArray(e);
		}, r.prototype.toCollection = function() {
			return new this.db.Collection(new this.db.WhereClause(this));
		}, r.prototype.orderBy = function(e) {
			return new this.db.Collection(new this.db.WhereClause(this, x(e) ? "[".concat(e.join("+"), "]") : e));
		}, r.prototype.reverse = function() {
			return this.toCollection().reverse();
		}, r.prototype.mapToClass = function(r) {
			for (var i = this.db, a = this.name, o = ((this.schema.mappedClass = r).prototype instanceof mt && (r = ((e) => {
				var t = o, n = e;
				if ("function" != typeof n && null !== n) throw new TypeError("Class extends value " + String(n) + " is not a constructor or null");
				function r() {
					this.constructor = t;
				}
				function o() {
					return null !== e && e.apply(this, arguments) || this;
				}
				return B(t, n), t.prototype = null === n ? Object.create(n) : (r.prototype = n.prototype, new r()), Object.defineProperty(o.prototype, "db", {
					get: function() {
						return i;
					},
					enumerable: !1,
					configurable: !0
				}), o.prototype.table = function() {
					return a;
				}, o;
			})(r)), /* @__PURE__ */ new Set()), e = r.prototype; e; e = F(e)) Object.getOwnPropertyNames(e).forEach(function(e) {
				return o.add(e);
			});
			function t(e) {
				if (!e) return e;
				var t, n = Object.create(r.prototype);
				for (t in e) if (!o.has(t)) try {
					n[t] = e[t];
				} catch (e) {}
				return n;
			}
			return this.schema.readHook && this.hook.reading.unsubscribe(this.schema.readHook), this.schema.readHook = t, this.hook("reading", t), r;
		}, r.prototype.defineClass = function() {
			return this.mapToClass(function(e) {
				a(this, e);
			});
		}, r.prototype.add = function(t, n) {
			var r = this, e = this.schema.primKey, o = e.auto, i = e.keyPath, a = t;
			return i && o && (a = vt(i)(t)), this._trans("readwrite", function(e) {
				return r.core.mutate({
					trans: e,
					type: "add",
					keys: null != n ? [n] : null,
					values: [a]
				});
			}).then(function(e) {
				return e.numFailures ? K.reject(e.failures[0]) : e.lastResult;
			}).then(function(e) {
				if (i) try {
					b(t, i, e);
				} catch (e) {}
				return e;
			});
		}, r.prototype.upsert = function(r, o) {
			var i = this, a = this.schema.primKey.keyPath;
			return this._trans("readwrite", function(n) {
				return i.core.get({
					trans: n,
					key: r
				}).then(function(t) {
					var e = null != t ? t : {};
					return kt(e, o), a && b(e, a, r), i.core.mutate({
						trans: n,
						type: "put",
						values: [e],
						keys: [r],
						upsert: !0,
						updates: {
							keys: [r],
							changeSpecs: [o]
						}
					}).then(function(e) {
						return e.numFailures ? K.reject(e.failures[0]) : !!t;
					});
				});
			});
		}, r.prototype.update = function(e, t) {
			return "object" != typeof e || x(e) ? this.where(":id").equals(e).modify(t) : void 0 === (e = c(e, this.schema.primKey.keyPath)) ? S(new k.InvalidArgument("Given object does not contain its primary key")) : this.where(":id").equals(e).modify(t);
		}, r.prototype.put = function(t, n) {
			var r = this, e = this.schema.primKey, o = e.auto, i = e.keyPath, a = t;
			return i && o && (a = vt(i)(t)), this._trans("readwrite", function(e) {
				return r.core.mutate({
					trans: e,
					type: "put",
					values: [a],
					keys: null != n ? [n] : null
				});
			}).then(function(e) {
				return e.numFailures ? K.reject(e.failures[0]) : e.lastResult;
			}).then(function(e) {
				if (i) try {
					b(t, i, e);
				} catch (e) {}
				return e;
			});
		}, r.prototype.delete = function(t) {
			var n = this;
			return this._trans("readwrite", function(e) {
				return n.core.mutate({
					trans: e,
					type: "delete",
					keys: [t]
				}).then(function(e) {
					return wt(n, [t], e);
				}).then(function(e) {
					return e.numFailures ? K.reject(e.failures[0]) : void 0;
				});
			});
		}, r.prototype.clear = function() {
			var t = this;
			return this._trans("readwrite", function(e) {
				return t.core.mutate({
					trans: e,
					type: "deleteRange",
					range: yt
				}).then(function(e) {
					return wt(t, null, e);
				});
			}).then(function(e) {
				return e.numFailures ? K.reject(e.failures[0]) : void 0;
			});
		}, r.prototype.bulkGet = function(t) {
			var n = this;
			return this._trans("readonly", function(e) {
				return n.core.getMany({
					keys: t,
					trans: e
				}).then(function(e) {
					return e.map(function(e) {
						return n.hook.reading.fire(e);
					});
				});
			});
		}, r.prototype.bulkAdd = function(o, e, t) {
			var i = this, a = Array.isArray(e) ? e : void 0, u = (t = t || (a ? void 0 : e)) ? t.allKeys : void 0;
			return this._trans("readwrite", function(e) {
				var t = i.schema.primKey, n = t.auto, t = t.keyPath;
				if (t && a) throw new k.InvalidArgument("bulkAdd(): keys argument invalid on tables with inbound keys");
				if (a && a.length !== o.length) throw new k.InvalidArgument("Arguments objects and keys must have the same length");
				var r = o.length, n = t && n ? o.map(vt(t)) : o;
				return i.core.mutate({
					trans: e,
					type: "add",
					keys: a,
					values: n,
					wantResults: u
				}).then(function(e) {
					var t = e.numFailures, n = e.failures;
					if (0 === t) return u ? e.results : e.lastResult;
					throw new he("".concat(i.name, ".bulkAdd(): ").concat(t, " of ").concat(r, " operations failed"), n);
				});
			});
		}, r.prototype.bulkPut = function(o, e, t) {
			var i = this, a = Array.isArray(e) ? e : void 0, u = (t = t || (a ? void 0 : e)) ? t.allKeys : void 0;
			return this._trans("readwrite", function(e) {
				var t = i.schema.primKey, n = t.auto, t = t.keyPath;
				if (t && a) throw new k.InvalidArgument("bulkPut(): keys argument invalid on tables with inbound keys");
				if (a && a.length !== o.length) throw new k.InvalidArgument("Arguments objects and keys must have the same length");
				var r = o.length, n = t && n ? o.map(vt(t)) : o;
				return i.core.mutate({
					trans: e,
					type: "put",
					keys: a,
					values: n,
					wantResults: u
				}).then(function(e) {
					var t = e.numFailures, n = e.failures;
					if (0 === t) return u ? e.results : e.lastResult;
					throw new he("".concat(i.name, ".bulkPut(): ").concat(t, " of ").concat(r, " operations failed"), n);
				});
			});
		}, r.prototype.bulkUpdate = function(t) {
			var h = this, n = this.core, r = t.map(function(e) {
				return e.key;
			}), o = t.map(function(e) {
				return e.changes;
			}), d = [];
			return this._trans("readwrite", function(e) {
				return n.getMany({
					trans: e,
					keys: r,
					cache: "clone"
				}).then(function(c) {
					var l = [], f = [], s = (t.forEach(function(e, t) {
						var n = e.key, r = e.changes, o = c[t];
						if (o) {
							for (var i = 0, a = Object.keys(r); i < a.length; i++) {
								var u = a[i], s = r[u];
								if (u === h.schema.primKey.keyPath) {
									if (0 !== C(s, n)) throw new k.Constraint("Cannot update primary key in bulkUpdate()");
								} else b(o, u, s);
							}
							d.push(t), l.push(n), f.push(o);
						}
					}), l.length);
					return n.mutate({
						trans: e,
						type: "put",
						keys: l,
						values: f,
						updates: {
							keys: r,
							changeSpecs: o
						}
					}).then(function(e) {
						var t = e.numFailures, n = e.failures;
						if (0 === t) return s;
						for (var r = 0, o = Object.keys(n); r < o.length; r++) {
							var i, a = o[r], u = d[Number(a)];
							null != u && (i = n[a], delete n[a], n[u] = i);
						}
						throw new he("".concat(h.name, ".bulkUpdate(): ").concat(t, " of ").concat(s, " operations failed"), n);
					});
				});
			});
		}, r.prototype.bulkDelete = function(t) {
			var r = this, o = t.length;
			return this._trans("readwrite", function(e) {
				return r.core.mutate({
					trans: e,
					type: "delete",
					keys: t
				}).then(function(e) {
					return wt(r, t, e);
				});
			}).then(function(e) {
				var t = e.numFailures, n = e.failures;
				if (0 === t) return e.lastResult;
				throw new he("".concat(r.name, ".bulkDelete(): ").concat(t, " of ").concat(o, " operations failed"), n);
			});
		};
		var Ot = r;
		function r() {}
		function Pt(o) {
			function t(e, t) {
				if (t) {
					for (var n = arguments.length, r = new Array(n - 1); --n;) r[n - 1] = arguments[n];
					return a[e].subscribe.apply(null, r), o;
				}
				if ("string" == typeof e) return a[e];
			}
			var a = {};
			t.addEventType = u;
			for (var e = 1, n = arguments.length; e < n; ++e) u(arguments[e]);
			return t;
			function u(e, n, r) {
				var o, i;
				if ("object" != typeof e) return n = n || xe, i = {
					subscribers: [],
					fire: r = r || g,
					subscribe: function(e) {
						-1 === i.subscribers.indexOf(e) && (i.subscribers.push(e), i.fire = n(i.fire, e));
					},
					unsubscribe: function(t) {
						i.subscribers = i.subscribers.filter(function(e) {
							return e !== t;
						}), i.fire = i.subscribers.reduce(n, r);
					}
				}, a[e] = t[e] = i;
				O(o = e).forEach(function(e) {
					var t = o[e];
					if (x(t)) u(e, o[e][0], o[e][1]);
					else {
						if ("asap" !== t) throw new k.InvalidArgument("Invalid event config");
						var n = u(e, ve, function() {
							for (var e = arguments.length, t = new Array(e); e--;) t[e] = arguments[e];
							n.subscribers.forEach(function(e) {
								Q(function() {
									e.apply(null, t);
								});
							});
						});
					}
				});
			}
		}
		function Kt(e, t) {
			return U(t).from({ prototype: e }), t;
		}
		function Et(e, t) {
			return !(e.filter || e.algorithm || e.or) && (t ? e.justLimit : !e.replayFilter);
		}
		function St(e, t) {
			e.filter = pt(e.filter, t);
		}
		function At(e, t, n) {
			var r = e.replayFilter;
			e.replayFilter = r ? function() {
				return pt(r(), t());
			} : t, e.justLimit = n && !r;
		}
		function Ct(e, t) {
			if (e.isPrimKey) return t.primaryKey;
			var n = t.getIndexByKeyPath(e.index);
			if (n) return n;
			throw new k.Schema("KeyPath " + e.index + " on object store " + t.name + " is not indexed");
		}
		function jt(e, t, n) {
			var r = Ct(e, t.schema);
			return t.openCursor({
				trans: n,
				values: !e.keysOnly,
				reverse: "prev" === e.dir,
				unique: !!e.unique,
				query: {
					index: r,
					range: e.range
				}
			});
		}
		function Tt(e, i, t, n) {
			var a, r, u = e.replayFilter ? pt(e.filter, e.replayFilter()) : e.filter;
			return e.or ? (a = {}, r = function(e, t, n) {
				var r, o;
				u && !u(t, n, function(e) {
					return t.stop(e);
				}, function(e) {
					return t.fail(e);
				}) || ("[object ArrayBuffer]" === (o = "" + (r = t.primaryKey)) && (o = "" + new Uint8Array(r)), m(a, o)) || (a[o] = !0, i(e, t, n));
			}, Promise.all([e.or._iterate(r, t), It(jt(e, n, t), e.algorithm, r, !e.keysOnly && e.valueMapper)])) : It(jt(e, n, t), pt(e.algorithm, u), i, !e.keysOnly && e.valueMapper);
		}
		function It(e, r, o, i) {
			var a = E(i ? function(e, t, n) {
				return o(i(e), t, n);
			} : o);
			return e.then(function(n) {
				if (n) return n.start(function() {
					var t = function() {
						return n.continue();
					};
					r && !r(n, function(e) {
						return t = e;
					}, function(e) {
						n.stop(e), t = g;
					}, function(e) {
						n.fail(e), t = g;
					}) || a(n.value, n, function(e) {
						return t = e;
					}), t();
				});
			});
		}
		o.prototype._read = function(e, t) {
			var n = this._ctx;
			return n.error ? n.table._trans(null, S.bind(null, n.error)) : n.table._trans("readonly", e).then(t);
		}, o.prototype._write = function(e) {
			var t = this._ctx;
			return t.error ? t.table._trans(null, S.bind(null, t.error)) : t.table._trans("readwrite", e, "locked");
		}, o.prototype._addAlgorithm = function(e) {
			var t = this._ctx;
			t.algorithm = pt(t.algorithm, e);
		}, o.prototype._iterate = function(e, t) {
			return Tt(this._ctx, e, t, this._ctx.table.core);
		}, o.prototype.clone = function(e) {
			var t = Object.create(this.constructor.prototype), n = Object.create(this._ctx);
			return e && a(n, e), t._ctx = n, t;
		}, o.prototype.raw = function() {
			return this._ctx.valueMapper = null, this;
		}, o.prototype.each = function(t) {
			var n = this._ctx;
			return this._read(function(e) {
				return Tt(n, t, e, n.table.core);
			});
		}, o.prototype.count = function(e) {
			var o = this;
			return this._read(function(e) {
				var t, n = o._ctx, r = n.table.core;
				return Et(n, !0) ? r.count({
					trans: e,
					query: {
						index: Ct(n, r.schema),
						range: n.range
					}
				}).then(function(e) {
					return Math.min(e, n.limit);
				}) : (t = 0, Tt(n, function() {
					return ++t, !1;
				}, e, r).then(function() {
					return t;
				}));
			}).then(e);
		}, o.prototype.sortBy = function(e, t) {
			var n = e.split(".").reverse(), r = n[0], o = n.length - 1;
			function i(e, t) {
				return t ? i(e[n[t]], t - 1) : e[r];
			}
			var a = "next" === this._ctx.dir ? 1 : -1;
			function u(e, t) {
				return C(i(e, o), i(t, o)) * a;
			}
			return this.toArray(function(e) {
				return e.sort(u);
			}).then(t);
		}, o.prototype.toArray = function(e) {
			var i = this;
			return this._read(function(e) {
				var t, n, r, o = i._ctx;
				return Et(o, !0) && 0 < o.limit ? (t = o.valueMapper, n = Ct(o, o.table.core.schema), o.table.core.query({
					trans: e,
					limit: o.limit,
					values: !0,
					direction: "prev" === o.dir ? "prev" : void 0,
					query: {
						index: n,
						range: o.range
					}
				}).then(function(e) {
					e = e.result;
					return t ? e.map(t) : e;
				})) : (r = [], Tt(o, function(e) {
					return r.push(e);
				}, e, o.table.core).then(function() {
					return r;
				}));
			}, e);
		}, o.prototype.offset = function(t) {
			var e = this._ctx;
			return t <= 0 || (e.offset += t, Et(e) ? At(e, function() {
				var n = t;
				return function(e, t) {
					return 0 === n || (1 === n ? --n : t(function() {
						e.advance(n), n = 0;
					}), !1);
				};
			}) : At(e, function() {
				var e = t;
				return function() {
					return --e < 0;
				};
			})), this;
		}, o.prototype.limit = function(e) {
			return this._ctx.limit = Math.min(this._ctx.limit, e), At(this._ctx, function() {
				var r = e;
				return function(e, t, n) {
					return --r <= 0 && t(n), 0 <= r;
				};
			}, !0), this;
		}, o.prototype.until = function(r, o) {
			return St(this._ctx, function(e, t, n) {
				return !r(e.value) || (t(n), o);
			}), this;
		}, o.prototype.first = function(e) {
			return this.limit(1).toArray(function(e) {
				return e[0];
			}).then(e);
		}, o.prototype.last = function(e) {
			return this.reverse().first(e);
		}, o.prototype.filter = function(t) {
			var e;
			return St(this._ctx, function(e) {
				return t(e.value);
			}), (e = this._ctx).isMatch = pt(e.isMatch, t), this;
		}, o.prototype.and = function(e) {
			return this.filter(e);
		}, o.prototype.or = function(e) {
			return new this.db.WhereClause(this._ctx.table, e, this);
		}, o.prototype.reverse = function() {
			return this._ctx.dir = "prev" === this._ctx.dir ? "next" : "prev", this._ondirectionchange && this._ondirectionchange(this._ctx.dir), this;
		}, o.prototype.desc = function() {
			return this.reverse();
		}, o.prototype.eachKey = function(n) {
			var e = this._ctx;
			return e.keysOnly = !e.isMatch, this.each(function(e, t) {
				n(t.key, t);
			});
		}, o.prototype.eachUniqueKey = function(e) {
			return this._ctx.unique = "unique", this.eachKey(e);
		}, o.prototype.eachPrimaryKey = function(n) {
			var e = this._ctx;
			return e.keysOnly = !e.isMatch, this.each(function(e, t) {
				n(t.primaryKey, t);
			});
		}, o.prototype.keys = function(e) {
			var t = this._ctx, n = (t.keysOnly = !t.isMatch, []);
			return this.each(function(e, t) {
				n.push(t.key);
			}).then(function() {
				return n;
			}).then(e);
		}, o.prototype.primaryKeys = function(e) {
			var n = this._ctx;
			if (Et(n, !0) && 0 < n.limit) return this._read(function(e) {
				var t = Ct(n, n.table.core.schema);
				return n.table.core.query({
					trans: e,
					values: !1,
					limit: n.limit,
					direction: "prev" === n.dir ? "prev" : void 0,
					query: {
						index: t,
						range: n.range
					}
				});
			}).then(function(e) {
				return e.result;
			}).then(e);
			n.keysOnly = !n.isMatch;
			var r = [];
			return this.each(function(e, t) {
				r.push(t.primaryKey);
			}).then(function() {
				return r;
			}).then(e);
		}, o.prototype.uniqueKeys = function(e) {
			return this._ctx.unique = "unique", this.keys(e);
		}, o.prototype.firstKey = function(e) {
			return this.limit(1).keys(function(e) {
				return e[0];
			}).then(e);
		}, o.prototype.lastKey = function(e) {
			return this.reverse().firstKey(e);
		}, o.prototype.distinct = function() {
			var n, e = this._ctx, e = e.index && e.table.schema.idxByName[e.index];
			return e && e.multi && (n = {}, St(this._ctx, function(e) {
				var e = e.primaryKey.toString(), t = m(n, e);
				return n[e] = !0, !t;
			})), this;
		}, o.prototype.modify = function(x) {
			var n = this, k = this._ctx;
			return this._write(function(p) {
				function y(e, t) {
					var n = t.failures;
					u += e - t.numFailures;
					for (var r = 0, o = O(n); r < o.length; r++) {
						var i = o[r];
						a.push(n[i]);
					}
				}
				var v = "function" == typeof x ? x : function(e) {
					return kt(e, x);
				}, m = k.table.core, e = m.schema.primaryKey, b = e.outbound, g = e.extractKey, w = 200, e = n.db._options.modifyChunkSize, a = (e && (w = "object" == typeof e ? e[m.name] || e["*"] || 200 : e), []), u = 0, t = [], _ = x === Dt;
				return n.clone().primaryKeys().then(function(f) {
					function h(s) {
						var c = Math.min(w, f.length - s), l = f.slice(s, s + c);
						return (_ ? Promise.resolve([]) : m.getMany({
							trans: p,
							keys: l,
							cache: "immutable"
						})).then(function(e) {
							var n = [], t = [], r = b ? [] : null, o = _ ? l : [];
							if (!_) for (var i = 0; i < c; ++i) {
								var a = e[i], u = {
									value: ee(a),
									primKey: f[s + i]
								};
								!1 !== v.call(u, u.value, u) && (null == u.value ? o.push(f[s + i]) : b || 0 === C(g(a), g(u.value)) ? (t.push(u.value), b && r.push(f[s + i])) : (o.push(f[s + i]), n.push(u.value)));
							}
							return Promise.resolve(0 < n.length && m.mutate({
								trans: p,
								type: "add",
								values: n
							}).then(function(e) {
								for (var t in e.failures) o.splice(parseInt(t), 1);
								y(n.length, e);
							})).then(function() {
								return (0 < t.length || d && "object" == typeof x) && m.mutate({
									trans: p,
									type: "put",
									keys: r,
									values: t,
									criteria: d,
									changeSpec: "function" != typeof x && x,
									isAdditionalChunk: 0 < s
								}).then(function(e) {
									return y(t.length, e);
								});
							}).then(function() {
								return (0 < o.length || d && _) && m.mutate({
									trans: p,
									type: "delete",
									keys: o,
									criteria: d,
									isAdditionalChunk: 0 < s
								}).then(function(e) {
									return wt(k.table, o, e);
								}).then(function(e) {
									return y(o.length, e);
								});
							}).then(function() {
								return f.length > s + c && h(s + w);
							});
						});
					}
					var d = Et(k) && k.limit === Infinity && ("function" != typeof x || _) && {
						index: k.index,
						range: k.range
					};
					return h(0).then(function() {
						if (0 < a.length) throw new fe("Error modifying one or more objects", a, u, t);
						return f.length;
					});
				});
			});
		}, o.prototype.delete = function() {
			var o = this._ctx, n = o.range;
			return !Et(o) || o.table.schema.yProps || !o.isPrimKey && 3 !== n.type ? this.modify(Dt) : this._write(function(e) {
				var t = o.table.core.schema.primaryKey, r = n;
				return o.table.core.count({
					trans: e,
					query: {
						index: t,
						range: r
					}
				}).then(function(n) {
					return o.table.core.mutate({
						trans: e,
						type: "deleteRange",
						range: r
					}).then(function(e) {
						var t = e.failures, e = e.numFailures;
						if (e) throw new fe("Could not delete some values", Object.keys(t).map(function(e) {
							return t[e];
						}), n - e);
						return n - e;
					});
				});
			});
		};
		var qt = o;
		function o() {}
		var Dt = function(e, t) {
			return t.value = null;
		};
		function Bt(e, t) {
			return e < t ? -1 : e === t ? 0 : 1;
		}
		function Rt(e, t) {
			return t < e ? -1 : e === t ? 0 : 1;
		}
		function j(e, t, n) {
			e = e instanceof Lt ? new e.Collection(e) : e;
			return e._ctx.error = new (n || TypeError)(t), e;
		}
		function Ft(e) {
			return new e.Collection(e, function() {
				return Mt("");
			}).limit(0);
		}
		function Nt(e, s, n, r) {
			var o, c, l, f, h, d, p, y = n.length;
			if (!n.every(function(e) {
				return "string" == typeof e;
			})) return j(e, lt);
			function t(e) {
				o = "next" === e ? function(e) {
					return e.toUpperCase();
				} : function(e) {
					return e.toLowerCase();
				}, c = "next" === e ? function(e) {
					return e.toLowerCase();
				} : function(e) {
					return e.toUpperCase();
				}, l = "next" === e ? Bt : Rt;
				var t = n.map(function(e) {
					return {
						lower: c(e),
						upper: o(e)
					};
				}).sort(function(e, t) {
					return l(e.lower, t.lower);
				});
				f = t.map(function(e) {
					return e.upper;
				}), h = t.map(function(e) {
					return e.lower;
				}), p = "next" === (d = e) ? "" : r;
			}
			t("next");
			var e = new e.Collection(e, function() {
				return T(f[0], h[y - 1] + r);
			}), v = (e._ondirectionchange = function(e) {
				t(e);
			}, 0);
			return e._addAlgorithm(function(e, t, n) {
				var r = e.key;
				if ("string" == typeof r) {
					var o = c(r);
					if (s(o, h, v)) return !0;
					for (var i = null, a = v; a < y; ++a) {
						var u = ((e, t, n, r, o, i) => {
							for (var a = Math.min(e.length, r.length), u = -1, s = 0; s < a; ++s) {
								var c = t[s];
								if (c !== r[s]) return o(e[s], n[s]) < 0 ? e.substr(0, s) + n[s] + n.substr(s + 1) : o(e[s], r[s]) < 0 ? e.substr(0, s) + r[s] + n.substr(s + 1) : 0 <= u ? e.substr(0, u) + t[u] + n.substr(u + 1) : null;
								o(e[s], c) < 0 && (u = s);
							}
							return a < r.length && "next" === i ? e + n.substr(e.length) : a < e.length && "prev" === i ? e.substr(0, n.length) : u < 0 ? null : e.substr(0, u) + r[u] + n.substr(u + 1);
						})(r, o, f[a], h[a], l, d);
						null === u && null === i ? v = a + 1 : (null === i || 0 < l(i, u)) && (i = u);
					}
					t(null !== i ? function() {
						e.continue(i + p);
					} : n);
				}
				return !1;
			}), e;
		}
		function T(e, t, n, r) {
			return {
				type: 2,
				lower: e,
				upper: t,
				lowerOpen: n,
				upperOpen: r
			};
		}
		function Mt(e) {
			return {
				type: 1,
				lower: e,
				upper: e
			};
		}
		Object.defineProperty(d.prototype, "Collection", {
			get: function() {
				return this._ctx.table.db.Collection;
			},
			enumerable: !1,
			configurable: !0
		}), d.prototype.between = function(e, t, n, r) {
			n = !1 !== n, r = !0 === r;
			try {
				return 0 < this._cmp(e, t) || 0 === this._cmp(e, t) && (n || r) && (!n || !r) ? Ft(this) : new this.Collection(this, function() {
					return T(e, t, !n, !r);
				});
			} catch (e) {
				return j(this, A);
			}
		}, d.prototype.equals = function(e) {
			return null == e ? j(this, A) : new this.Collection(this, function() {
				return Mt(e);
			});
		}, d.prototype.above = function(e) {
			return null == e ? j(this, A) : new this.Collection(this, function() {
				return T(e, void 0, !0);
			});
		}, d.prototype.aboveOrEqual = function(e) {
			return null == e ? j(this, A) : new this.Collection(this, function() {
				return T(e, void 0, !1);
			});
		}, d.prototype.below = function(e) {
			return null == e ? j(this, A) : new this.Collection(this, function() {
				return T(void 0, e, !1, !0);
			});
		}, d.prototype.belowOrEqual = function(e) {
			return null == e ? j(this, A) : new this.Collection(this, function() {
				return T(void 0, e);
			});
		}, d.prototype.startsWith = function(e) {
			return "string" != typeof e ? j(this, lt) : this.between(e, e + ct, !0, !0);
		}, d.prototype.startsWithIgnoreCase = function(e) {
			return "" === e ? this.startsWith(e) : Nt(this, function(e, t) {
				return 0 === e.indexOf(t[0]);
			}, [e], ct);
		}, d.prototype.equalsIgnoreCase = function(e) {
			return Nt(this, function(e, t) {
				return e === t[0];
			}, [e], "");
		}, d.prototype.anyOfIgnoreCase = function() {
			var e = n.apply(ae, arguments);
			return 0 === e.length ? Ft(this) : Nt(this, function(e, t) {
				return -1 !== t.indexOf(e);
			}, e, "");
		}, d.prototype.startsWithAnyOfIgnoreCase = function() {
			var e = n.apply(ae, arguments);
			return 0 === e.length ? Ft(this) : Nt(this, function(t, e) {
				return e.some(function(e) {
					return 0 === t.indexOf(e);
				});
			}, e, ct);
		}, d.prototype.anyOf = function() {
			var e, o, t = this, i = n.apply(ae, arguments), a = this._cmp;
			try {
				i.sort(a);
			} catch (e) {
				return j(this, A);
			}
			return 0 === i.length ? Ft(this) : ((e = new this.Collection(this, function() {
				return T(i[0], i[i.length - 1]);
			}))._ondirectionchange = function(e) {
				a = "next" === e ? t._ascending : t._descending, i.sort(a);
			}, o = 0, e._addAlgorithm(function(e, t, n) {
				for (var r = e.key; 0 < a(r, i[o]);) if (++o === i.length) return t(n), !1;
				return 0 === a(r, i[o]) || (t(function() {
					e.continue(i[o]);
				}), !1);
			}), e);
		}, d.prototype.notEqual = function(e) {
			return this.inAnyRange([[-Infinity, e], [e, this.db._maxKey]], {
				includeLowers: !1,
				includeUppers: !1
			});
		}, d.prototype.noneOf = function() {
			var e = n.apply(ae, arguments);
			if (0 === e.length) return new this.Collection(this);
			try {
				e.sort(this._ascending);
			} catch (e) {
				return j(this, A);
			}
			var t = e.reduce(function(e, t) {
				return e ? e.concat([[e[e.length - 1][1], t]]) : [[-Infinity, t]];
			}, null);
			return t.push([e[e.length - 1], this.db._maxKey]), this.inAnyRange(t, {
				includeLowers: !1,
				includeUppers: !1
			});
		}, d.prototype.inAnyRange = function(e, t) {
			var i = this, a = this._cmp, u = this._ascending, n = this._descending, s = this._min, c = this._max;
			if (0 === e.length) return Ft(this);
			if (!e.every(function(e) {
				return void 0 !== e[0] && void 0 !== e[1] && u(e[0], e[1]) <= 0;
			})) return j(this, "First argument to inAnyRange() must be an Array of two-value Arrays [lower,upper] where upper must not be lower than lower", k.InvalidArgument);
			var r = !t || !1 !== t.includeLowers, o = t && !0 === t.includeUppers;
			var l, f = u;
			function h(e, t) {
				return f(e[0], t[0]);
			}
			try {
				(l = e.reduce(function(e, t) {
					for (var n = 0, r = e.length; n < r; ++n) {
						var o = e[n];
						if (a(t[0], o[1]) < 0 && 0 < a(t[1], o[0])) {
							o[0] = s(o[0], t[0]), o[1] = c(o[1], t[1]);
							break;
						}
					}
					return n === r && e.push(t), e;
				}, [])).sort(h);
			} catch (e) {
				return j(this, A);
			}
			var d = 0, p = o ? function(e) {
				return 0 < u(e, l[d][1]);
			} : function(e) {
				return 0 <= u(e, l[d][1]);
			}, y = r ? function(e) {
				return 0 < n(e, l[d][0]);
			} : function(e) {
				return 0 <= n(e, l[d][0]);
			};
			var v = p, t = new this.Collection(this, function() {
				return T(l[0][0], l[l.length - 1][1], !r, !o);
			});
			return t._ondirectionchange = function(e) {
				f = "next" === e ? (v = p, u) : (v = y, n), l.sort(h);
			}, t._addAlgorithm(function(e, t, n) {
				for (var r, o = e.key; v(o);) if (++d === l.length) return t(n), !1;
				return !p(r = o) && !y(r) || (0 === i._cmp(o, l[d][1]) || 0 === i._cmp(o, l[d][0]) || t(function() {
					f === u ? e.continue(l[d][0]) : e.continue(l[d][1]);
				}), !1);
			}), t;
		}, d.prototype.startsWithAnyOf = function() {
			var e = n.apply(ae, arguments);
			return e.every(function(e) {
				return "string" == typeof e;
			}) ? 0 === e.length ? Ft(this) : this.inAnyRange(e.map(function(e) {
				return [e, e + ct];
			})) : j(this, "startsWithAnyOf() only works with strings");
		};
		var Lt = d;
		function d() {}
		function I(t) {
			return E(function(e) {
				return Ut(e), t(e.target.error), !1;
			});
		}
		function Ut(e) {
			e.stopPropagation && e.stopPropagation(), e.preventDefault && e.preventDefault();
		}
		var zt = "storagemutated", Vt = "x-storagemutated-1", Wt = Pt(null, zt), Yt = (p.prototype._lock = function() {
			return $(!P.global), ++this._reculock, 1 !== this._reculock || P.global || (P.lockOwnerFor = this), this;
		}, p.prototype._unlock = function() {
			if ($(!P.global), 0 == --this._reculock) for (P.global || (P.lockOwnerFor = null); 0 < this._blockedFuncs.length && !this._locked();) {
				var e = this._blockedFuncs.shift();
				try {
					at(e[1], e[0]);
				} catch (e) {}
			}
			return this;
		}, p.prototype._locked = function() {
			return this._reculock && P.lockOwnerFor !== this;
		}, p.prototype.create = function(t) {
			var n = this;
			if (this.mode) {
				var e = this.db.idbdb, r = this.db._state.dbOpenError;
				if ($(!this.idbtrans), !t && !e) switch (r && r.name) {
					case "DatabaseClosedError": throw new k.DatabaseClosed(r);
					case "MissingAPIError": throw new k.MissingAPI(r.message, r);
					default: throw new k.OpenFailed(r);
				}
				if (!this.active) throw new k.TransactionInactive();
				$(null === this._completion._state), (t = this.idbtrans = t || (this.db.core || e).transaction(this.storeNames, this.mode, { durability: this.chromeTransactionDurability })).onerror = E(function(e) {
					Ut(e), n._reject(t.error);
				}), t.onabort = E(function(e) {
					Ut(e), n.active && n._reject(new k.Abort(t.error)), n.active = !1, n.on("abort").fire(e);
				}), t.oncomplete = E(function() {
					n.active = !1, n._resolve(), "mutatedParts" in t && Wt.storagemutated.fire(t.mutatedParts);
				});
			}
			return this;
		}, p.prototype._promise = function(n, r, o) {
			var e, i = this;
			return "readwrite" === n && "readwrite" !== this.mode ? S(new k.ReadOnly("Transaction is readonly")) : this.active ? this._locked() ? new K(function(e, t) {
				i._blockedFuncs.push([function() {
					i._promise(n, r, o).then(e, t);
				}, P]);
			}) : o ? v(function() {
				var e = new K(function(e, t) {
					i._lock();
					var n = r(e, t, i);
					n && n.then && n.then(e, t);
				});
				return e.finally(function() {
					return i._unlock();
				}), e._lib = !0, e;
			}) : ((e = new K(function(e, t) {
				var n = r(e, t, i);
				n && n.then && n.then(e, t);
			}))._lib = !0, e) : S(new k.TransactionInactive());
		}, p.prototype._root = function() {
			return this.parent ? this.parent._root() : this;
		}, p.prototype.waitFor = function(e) {
			var t, r = this._root(), o = K.resolve(e), i = (r._waitingFor ? r._waitingFor = r._waitingFor.then(function() {
				return o;
			}) : (r._waitingFor = o, r._waitingQueue = [], t = r.idbtrans.objectStore(r.storeNames[0]), function e() {
				for (++r._spinCount; r._waitingQueue.length;) r._waitingQueue.shift()();
				r._waitingFor && (t.get(-Infinity).onsuccess = e);
			}()), r._waitingFor);
			return new K(function(t, n) {
				o.then(function(e) {
					return r._waitingQueue.push(E(t.bind(null, e)));
				}, function(e) {
					return r._waitingQueue.push(E(n.bind(null, e)));
				}).finally(function() {
					r._waitingFor === i && (r._waitingFor = null);
				});
			});
		}, p.prototype.abort = function() {
			this.active && (this.active = !1, this.idbtrans && this.idbtrans.abort(), this._reject(new k.Abort()));
		}, p.prototype.table = function(e) {
			var t = this._memoizedTables || (this._memoizedTables = {});
			if (m(t, e)) return t[e];
			var n = this.schema[e];
			if (n) return (n = new this.db.Table(e, n, this)).core = this.db.core.table(e), t[e] = n;
			throw new k.NotFound("Table " + e + " not part of transaction");
		}, p);
		function p() {}
		function $t(e, t, n, r, o, i, a, u) {
			return {
				name: e,
				keyPath: t,
				unique: n,
				multi: r,
				auto: o,
				compound: i,
				src: (n && !a ? "&" : "") + (r ? "*" : "") + (o ? "++" : "") + Qt(t),
				type: u
			};
		}
		function Qt(e) {
			return "string" == typeof e ? e : e ? "[" + [].join.call(e, "+") + "]" : "";
		}
		function Gt(e, t, n) {
			return {
				name: e,
				primKey: t,
				indexes: n,
				mappedClass: null,
				idxByName: (r = function(e) {
					return [e.name, e];
				}, n.reduce(function(e, t, n) {
					t = r(t, n);
					return t && (e[t[0]] = t[1]), e;
				}, {}))
			};
			var r;
		}
		var Xt = function(e) {
			try {
				return e.only([[]]), Xt = function() {
					return [[]];
				}, [[]];
			} catch (e) {
				return Xt = function() {
					return ct;
				}, ct;
			}
		};
		function Ht(t) {
			return null == t ? function() {} : "string" == typeof t ? 1 === (n = t).split(".").length ? function(e) {
				return e[n];
			} : function(e) {
				return c(e, n);
			} : function(e) {
				return c(e, t);
			};
			var n;
		}
		function Jt(e) {
			return [].slice.call(e);
		}
		var Zt = 0;
		function en(e) {
			return null == e ? ":id" : "string" == typeof e ? e : "[".concat(e.join("+"), "]");
		}
		function tn(e, o, t) {
			function _(e) {
				if (3 === e.type) return null;
				if (4 === e.type) throw new Error("Cannot convert never type to IDBKeyRange");
				var t = e.lower, n = e.upper, r = e.lowerOpen, e = e.upperOpen;
				return void 0 === t ? void 0 === n ? null : o.upperBound(n, !!e) : void 0 === n ? o.lowerBound(t, !!r) : o.bound(t, n, !!r, !!e);
			}
			function n(e) {
				var p, y, w = e.name;
				return {
					name: w,
					schema: e,
					mutate: function(e) {
						var y = e.trans, v = e.type, m = e.keys, b = e.values, g = e.range;
						return new Promise(function(t, e) {
							t = E(t);
							var n = y.objectStore(w), r = null == n.keyPath, o = "put" === v || "add" === v;
							if (!o && "delete" !== v && "deleteRange" !== v) throw new Error("Invalid operation type: " + v);
							var i, a = (m || b || { length: 1 }).length;
							if (m && b && m.length !== b.length) throw new Error("Given keys array must have same length as given values array.");
							if (0 === a) return t({
								numFailures: 0,
								failures: {},
								results: [],
								lastResult: void 0
							});
							function u(e) {
								++l, Ut(e);
							}
							var s = [], c = [], l = 0;
							if ("deleteRange" === v) {
								if (4 === g.type) return t({
									numFailures: l,
									failures: c,
									results: [],
									lastResult: void 0
								});
								3 === g.type ? s.push(i = n.clear()) : s.push(i = n.delete(_(g)));
							} else {
								var r = o ? r ? [b, m] : [b, null] : [m, null], f = r[0], h = r[1];
								if (o) for (var d = 0; d < a; ++d) s.push(i = h && void 0 !== h[d] ? n[v](f[d], h[d]) : n[v](f[d])), i.onerror = u;
								else for (d = 0; d < a; ++d) s.push(i = n[v](f[d])), i.onerror = u;
							}
							function p(e) {
								e = e.target.result, s.forEach(function(e, t) {
									return null != e.error && (c[t] = e.error);
								}), t({
									numFailures: l,
									failures: c,
									results: "delete" === v ? m : s.map(function(e) {
										return e.result;
									}),
									lastResult: e
								});
							}
							i.onerror = function(e) {
								u(e), p(e);
							}, i.onsuccess = p;
						});
					},
					getMany: function(e) {
						var f = e.trans, h = e.keys;
						return new Promise(function(t, e) {
							t = E(t);
							for (var n, r = f.objectStore(w), o = h.length, i = new Array(o), a = 0, u = 0, s = function(e) {
								e = e.target;
								i[e._pos] = e.result, ++u === a && t(i);
							}, c = I(e), l = 0; l < o; ++l) null != h[l] && ((n = r.get(h[l]))._pos = l, n.onsuccess = s, n.onerror = c, ++a);
							0 === a && t(i);
						});
					},
					get: function(e) {
						var r = e.trans, o = e.key;
						return new Promise(function(t, e) {
							t = E(t);
							var n = r.objectStore(w).get(o);
							n.onsuccess = function(e) {
								return t(e.target.result);
							}, n.onerror = I(e);
						});
					},
					query: (p = a, y = u, function(d) {
						return new Promise(function(t, e) {
							t = E(t);
							var n, r, o, i, a = d.trans, u = d.values, s = d.limit, c = d.query, l = null != (l = d.direction) ? l : "next", f = s === Infinity ? void 0 : s, h = c.index, c = c.range, a = a.objectStore(w), a = h.isPrimaryKey ? a : a.index(h.name), h = _(c);
							if (0 === s) return t({ result: [] });
							y ? (c = {
								query: h,
								count: f,
								direction: l
							}, (n = u ? a.getAll(c) : a.getAllKeys(c)).onsuccess = function(e) {
								return t({ result: e.target.result });
							}, n.onerror = I(e)) : p && "next" === l ? ((n = u ? a.getAll(h, f) : a.getAllKeys(h, f)).onsuccess = function(e) {
								return t({ result: e.target.result });
							}, n.onerror = I(e)) : (r = 0, o = !u && "openKeyCursor" in a ? a.openKeyCursor(h, l) : a.openCursor(h, l), i = [], o.onsuccess = function() {
								var e = o.result;
								return !e || (i.push(u ? e.value : e.primaryKey), ++r === s) ? t({ result: i }) : void e.continue();
							}, o.onerror = I(e));
						});
					}),
					openCursor: function(e) {
						var c = e.trans, i = e.values, a = e.query, u = e.reverse, l = e.unique;
						return new Promise(function(t, n) {
							t = E(t);
							var e = a.index, r = a.range, o = c.objectStore(w), o = e.isPrimaryKey ? o : o.index(e.name), e = u ? l ? "prevunique" : "prev" : l ? "nextunique" : "next", s = !i && "openKeyCursor" in o ? o.openKeyCursor(_(r), e) : o.openCursor(_(r), e);
							s.onerror = I(n), s.onsuccess = E(function(e) {
								var r, o, i, a, u = s.result;
								u ? (u.___id = ++Zt, u.done = !1, r = u.continue.bind(u), o = (o = u.continuePrimaryKey) && o.bind(u), i = u.advance.bind(u), a = function() {
									throw new Error("Cursor not stopped");
								}, u.trans = c, u.stop = u.continue = u.continuePrimaryKey = u.advance = function() {
									throw new Error("Cursor not started");
								}, u.fail = E(n), u.next = function() {
									var e = this, t = 1;
									return this.start(function() {
										return t-- ? e.continue() : e.stop();
									}).then(function() {
										return e;
									});
								}, u.start = function(e) {
									function t() {
										if (s.result) try {
											e();
										} catch (e) {
											u.fail(e);
										}
										else u.done = !0, u.start = function() {
											throw new Error("Cursor behind last entry");
										}, u.stop();
									}
									var n = new Promise(function(t, e) {
										t = E(t), s.onerror = I(e), u.fail = e, u.stop = function(e) {
											u.stop = u.continue = u.continuePrimaryKey = u.advance = a, t(e);
										};
									});
									return s.onsuccess = E(function(e) {
										s.onsuccess = t, t();
									}), u.continue = r, u.continuePrimaryKey = o, u.advance = i, t(), n;
								}, t(u)) : t(null);
							}, n);
						});
					},
					count: function(e) {
						var t = e.query, o = e.trans, i = t.index, a = t.range;
						return new Promise(function(t, e) {
							var n = o.objectStore(w), n = i.isPrimaryKey ? n : n.index(i.name), r = _(a), r = r ? n.count(r) : n.count();
							r.onsuccess = E(function(e) {
								return t(e.target.result);
							}), r.onerror = I(e);
						});
					}
				};
			}
			r = t, i = Jt((t = e).objectStoreNames), s = 0 < i.length ? r.objectStore(i[0]) : {};
			var r, t = {
				schema: {
					name: t.name,
					tables: i.map(function(e) {
						return r.objectStore(e);
					}).map(function(t) {
						var e = t.keyPath, n = t.autoIncrement, r = x(e), o = {}, r = {
							name: t.name,
							primaryKey: {
								name: null,
								isPrimaryKey: !0,
								outbound: null == e,
								compound: r,
								keyPath: e,
								autoIncrement: n,
								unique: !0,
								extractKey: Ht(e)
							},
							indexes: Jt(t.indexNames).map(function(e) {
								return t.index(e);
							}).map(function(e) {
								var t = e.name, n = e.unique, r = e.multiEntry, e = e.keyPath, t = {
									name: t,
									compound: x(e),
									keyPath: e,
									unique: n,
									multiEntry: r,
									extractKey: Ht(e)
								};
								return o[en(e)] = t;
							}),
							getIndexByKeyPath: function(e) {
								return o[en(e)];
							}
						};
						return o[":id"] = r.primaryKey, null != e && (o[en(e)] = r.primaryKey), r;
					})
				},
				hasGetAll: 0 < i.length && "getAll" in s && !("undefined" != typeof navigator && /Safari/.test(navigator.userAgent) && !/(Chrome\/|Edge\/)/.test(navigator.userAgent) && [].concat(navigator.userAgent.match(/Safari\/(\d*)/))[1] < 604),
				hasIdb3Features: "getAllRecords" in s
			}, i = t.schema, a = t.hasGetAll, u = t.hasIdb3Features, s = i.tables.map(n), c = {};
			return s.forEach(function(e) {
				return c[e.name] = e;
			}), {
				stack: "dbcore",
				transaction: e.transaction.bind(e),
				table: function(e) {
					if (c[e]) return c[e];
					throw new Error("Table '".concat(e, "' not found"));
				},
				MIN_KEY: -Infinity,
				MAX_KEY: Xt(o),
				schema: i
			};
		}
		function nn(e, t, n, r) {
			n = n.IDBKeyRange;
			return t = tn(t, n, r), { dbcore: e.dbcore.reduce(function(e, t) {
				t = t.create;
				return _(_({}, e), t(e));
			}, t) };
		}
		function rn(n, e) {
			var t = e.db, t = nn(n._middlewares, t, n._deps, e);
			n.core = t.dbcore, n.tables.forEach(function(e) {
				var t = e.name;
				n.core.schema.tables.some(function(e) {
					return e.name === t;
				}) && (e.core = n.core.table(t), n[t] instanceof n.Table) && (n[t].core = e.core);
			});
		}
		function on(o, e, t, i) {
			t.forEach(function(n) {
				var r = i[n];
				e.forEach(function(e) {
					var t = function e(t, n) {
						return z(t, n) || (t = F(t)) && e(t, n);
					}(e, n);
					(!t || "value" in t && void 0 === t.value) && (e === o.Transaction.prototype || e instanceof o.Transaction ? u(e, n, {
						get: function() {
							return this.table(n);
						},
						set: function(e) {
							L(this, n, {
								value: e,
								writable: !0,
								configurable: !0,
								enumerable: !0
							});
						}
					}) : e[n] = new o.Table(n, r));
				});
			});
		}
		function an(n, e) {
			e.forEach(function(e) {
				for (var t in e) e[t] instanceof n.Table && delete e[t];
			});
		}
		function un(e, t) {
			return e._cfg.version - t._cfg.version;
		}
		function sn(n, r, o, e) {
			var i = n._dbSchema, a = (o.objectStoreNames.contains("$meta") && !i.$meta && (i.$meta = Gt("$meta", vn("")[0], []), n._storeNames.push("$meta")), n._createTransaction("readwrite", n._storeNames, i)), u = (a.create(o), a._completion.catch(e), a._reject.bind(a)), s = P.transless || P;
			v(function() {
				if (P.trans = a, P.transless = s, 0 !== r) return rn(n, o), t = r, ((e = a).storeNames.includes("$meta") ? e.table("$meta").get("version").then(function(e) {
					return null != e ? e : t;
				}) : K.resolve(t)).then(function(e) {
					var s = n, c = e, l = a, f = o, t = [], e = s._versions, h = s._dbSchema = pn(0, s.idbdb, f);
					return 0 === (e = e.filter(function(e) {
						return e._cfg.version >= c;
					})).length ? K.resolve() : (e.forEach(function(u) {
						t.push(function() {
							var t, n, r, o = h, e = u._cfg.dbschema, i = (yn(s, o, f), yn(s, e, f), h = s._dbSchema = e, ln(o, e)), a = (i.add.forEach(function(e) {
								fn(f, e[0], e[1].primKey, e[1].indexes);
							}), i.change.forEach(function(e) {
								if (e.recreate) throw new k.Upgrade("Not yet support for changing primary key");
								var t = f.objectStore(e.name);
								e.add.forEach(function(e) {
									return dn(t, e);
								}), e.change.forEach(function(e) {
									t.deleteIndex(e.name), dn(t, e);
								}), e.del.forEach(function(e) {
									return t.deleteIndex(e);
								});
							}), u._cfg.contentUpgrade);
							if (a && u._cfg.version > c) return rn(s, f), l._memoizedTables = {}, t = G(e), i.del.forEach(function(e) {
								t[e] = o[e];
							}), an(s, [s.Transaction.prototype]), on(s, [s.Transaction.prototype], O(t), t), l.schema = t, (n = ue(a)) && nt(), e = K.follow(function() {
								var e;
								(r = a(l)) && n && (e = w.bind(null, null), r.then(e, e));
							}), r && "function" == typeof r.then ? K.resolve(r) : e.then(function() {
								return r;
							});
						}), t.push(function(e) {
							var t = u._cfg.dbschema, n = e;
							[].slice.call(n.db.objectStoreNames).forEach(function(e) {
								return null == t[e] && n.db.deleteObjectStore(e);
							}), an(s, [s.Transaction.prototype]), on(s, [s.Transaction.prototype], s._storeNames, s._dbSchema), l.schema = s._dbSchema;
						}), t.push(function(e) {
							s.idbdb.objectStoreNames.contains("$meta") && (Math.ceil(s.idbdb.version / 10) === u._cfg.version ? (s.idbdb.deleteObjectStore("$meta"), delete s._dbSchema.$meta, s._storeNames = s._storeNames.filter(function(e) {
								return "$meta" !== e;
							})) : e.objectStore("$meta").put(u._cfg.version, "version"));
						});
					}), function e() {
						return t.length ? K.resolve(t.shift()(l.idbtrans)).then(e) : K.resolve();
					}().then(function() {
						hn(h, f);
					}));
				}).catch(u);
				var e, t;
				O(i).forEach(function(e) {
					fn(o, e, i[e].primKey, i[e].indexes);
				}), rn(n, o), K.follow(function() {
					return n.on.populate.fire(a);
				}).catch(u);
			});
		}
		function cn(e, r) {
			hn(e._dbSchema, r), r.db.version % 10 != 0 || r.objectStoreNames.contains("$meta") || r.db.createObjectStore("$meta").add(Math.ceil(r.db.version / 10 - 1), "version");
			var t = pn(0, e.idbdb, r);
			yn(e, e._dbSchema, r);
			for (var n = 0, o = ln(t, e._dbSchema).change; n < o.length; n++) {
				var i = ((t) => {
					if (t.change.length || t.recreate) return console.warn("Unable to patch indexes of table ".concat(t.name, " because it has changes on the type of index or primary key.")), { value: void 0 };
					var n = r.objectStore(t.name);
					t.add.forEach(function(e) {
						l && console.debug("Dexie upgrade patch: Creating missing index ".concat(t.name, ".").concat(e.src)), dn(n, e);
					});
				})(o[n]);
				if ("object" == typeof i) return i.value;
			}
		}
		function ln(e, t) {
			var n, r = {
				del: [],
				add: [],
				change: []
			};
			for (n in e) t[n] || r.del.push(n);
			for (n in t) {
				var o = e[n], i = t[n];
				if (o) {
					var a = {
						name: n,
						def: i,
						recreate: !1,
						del: [],
						add: [],
						change: []
					};
					if ("" + (o.primKey.keyPath || "") != "" + (i.primKey.keyPath || "") || o.primKey.auto !== i.primKey.auto) a.recreate = !0, r.change.push(a);
					else {
						var u = o.idxByName, s = i.idxByName, c = void 0;
						for (c in u) s[c] || a.del.push(c);
						for (c in s) {
							var l = u[c], f = s[c];
							l ? l.src !== f.src && a.change.push(f) : a.add.push(f);
						}
						(0 < a.del.length || 0 < a.add.length || 0 < a.change.length) && r.change.push(a);
					}
				} else r.add.push([n, i]);
			}
			return r;
		}
		function fn(e, t, n, r) {
			var o = e.db.createObjectStore(t, n.keyPath ? {
				keyPath: n.keyPath,
				autoIncrement: n.auto
			} : { autoIncrement: n.auto });
			r.forEach(function(e) {
				return dn(o, e);
			});
		}
		function hn(t, n) {
			O(t).forEach(function(e) {
				n.db.objectStoreNames.contains(e) || (l && console.debug("Dexie: Creating missing table", e), fn(n, e, t[e].primKey, t[e].indexes));
			});
		}
		function dn(e, t) {
			e.createIndex(t.name, t.keyPath, {
				unique: t.unique,
				multiEntry: t.multi
			});
		}
		function pn(e, t, u) {
			var s = {};
			return W(t.objectStoreNames, 0).forEach(function(e) {
				for (var t = u.objectStore(e), n = $t(Qt(a = t.keyPath), a || "", !0, !1, !!t.autoIncrement, a && "string" != typeof a, !0), r = [], o = 0; o < t.indexNames.length; ++o) {
					var i = t.index(t.indexNames[o]), a = i.keyPath, i = $t(i.name, a, !!i.unique, !!i.multiEntry, !1, a && "string" != typeof a, !1);
					r.push(i);
				}
				s[e] = Gt(e, n, r);
			}), s;
		}
		function yn(e, t, n) {
			for (var r = n.db.objectStoreNames, o = 0; o < r.length; ++o) {
				var i = r[o], a = n.objectStore(i);
				e._hasGetAll = "getAll" in a;
				for (var u = 0; u < a.indexNames.length; ++u) {
					var s, c = a.indexNames[u], l = a.index(c).keyPath, l = "string" == typeof l ? l : "[" + W(l).join("+") + "]";
					t[i] && (s = t[i].idxByName[l]) && (s.name = c, delete t[i].idxByName[l], t[i].idxByName[c] = s);
				}
			}
			"undefined" != typeof navigator && /Safari/.test(navigator.userAgent) && !/(Chrome\/|Edge\/)/.test(navigator.userAgent) && f.WorkerGlobalScope && f instanceof f.WorkerGlobalScope && [].concat(navigator.userAgent.match(/Safari\/(\d*)/))[1] < 604 && (e._hasGetAll = !1);
		}
		function vn(e) {
			return e.split(",").map(function(e, t) {
				var n = e.split(":"), r = null == (r = n[1]) ? void 0 : r.trim(), n = (e = n[0].trim()).replace(/([&*]|\+\+)/g, ""), o = /^\[/.test(n) ? n.match(/^\[(.*)\]$/)[1].split("+") : n;
				return $t(n, o || null, /\&/.test(e), /\*/.test(e), /\+\+/.test(e), x(o), 0 === t, r);
			});
		}
		bn.prototype._createTableSchema = Gt, bn.prototype._parseIndexSyntax = vn, bn.prototype._parseStoresSpec = function(r, o) {
			var i = this;
			O(r).forEach(function(e) {
				if (null !== r[e]) {
					var t = i._parseIndexSyntax(r[e]), n = t.shift();
					if (!n) throw new k.Schema("Invalid schema for table " + e + ": " + r[e]);
					if (n.unique = !0, n.multi) throw new k.Schema("Primary key cannot be multiEntry*");
					t.forEach(function(e) {
						if (e.auto) throw new k.Schema("Only primary key can be marked as autoIncrement (++)");
						if (!e.keyPath) throw new k.Schema("Index must have a name and cannot be an empty string");
					});
					n = i._createTableSchema(e, n, t);
					o[e] = n;
				}
			});
		}, bn.prototype.stores = function(e) {
			var t = this.db, e = (this._cfg.storesSource = this._cfg.storesSource ? a(this._cfg.storesSource, e) : e, t._versions), n = {}, r = {};
			return e.forEach(function(e) {
				a(n, e._cfg.storesSource), r = e._cfg.dbschema = {}, e._parseStoresSpec(n, r);
			}), t._dbSchema = r, an(t, [
				t._allTables,
				t,
				t.Transaction.prototype
			]), on(t, [
				t._allTables,
				t,
				t.Transaction.prototype,
				this._cfg.tables
			], O(r), r), t._storeNames = O(r), this;
		}, bn.prototype.upgrade = function(e) {
			return this._cfg.contentUpgrade = ke(this._cfg.contentUpgrade || g, e), this;
		};
		var mn = bn;
		function bn() {}
		var gn = (() => {
			var o, i, t;
			return "undefined" != typeof FinalizationRegistry && "undefined" != typeof WeakRef ? (o = /* @__PURE__ */ new Set(), i = new FinalizationRegistry(function(e) {
				o.delete(e);
			}), {
				toArray: function() {
					return Array.from(o).map(function(e) {
						return e.deref();
					}).filter(function(e) {
						return void 0 !== e;
					});
				},
				add: function(e) {
					var t = new WeakRef(e._novip);
					o.add(t), i.register(e._novip, t, t), o.size > e._options.maxConnections && (t = o.values().next().value, o.delete(t), i.unregister(t));
				},
				remove: function(e) {
					if (e) for (var t = o.values(), n = t.next(); !n.done;) {
						var r = n.value;
						if (r.deref() === e._novip) return o.delete(r), void i.unregister(r);
						n = t.next();
					}
				}
			}) : (t = [], {
				toArray: function() {
					return t;
				},
				add: function(e) {
					t.push(e._novip);
				},
				remove: function(e) {
					e && -1 !== (e = t.indexOf(e._novip)) && t.splice(e, 1);
				}
			});
		})();
		function wn(e, t) {
			var n = e._dbNamesDB;
			return n || (n = e._dbNamesDB = new y(ft, {
				addons: [],
				indexedDB: e,
				IDBKeyRange: t
			})).version(1).stores({ dbnames: "name" }), n.table("dbnames");
		}
		function _n(e) {
			return e && "function" == typeof e.databases;
		}
		function xn(e) {
			return v(function() {
				return P.letThrough = !0, e();
			});
		}
		function kn(e) {
			return !("from" in e);
		}
		var q = function(e, t) {
			var n;
			if (!this) return n = new q(), e && "d" in e && a(n, e), n;
			a(this, arguments.length ? {
				d: 1,
				from: e,
				to: 1 < arguments.length ? t : e
			} : { d: 0 });
		};
		function On(e, t, n) {
			var r = C(t, n);
			if (!isNaN(r)) {
				if (0 < r) throw RangeError();
				if (kn(e)) return a(e, {
					from: t,
					to: n,
					d: 1
				});
				var r = e.l, o = e.r;
				if (C(n, e.from) < 0) return r ? On(r, t, n) : e.l = {
					from: t,
					to: n,
					d: 1,
					l: null,
					r: null
				}, Sn(e);
				if (0 < C(t, e.to)) return o ? On(o, t, n) : e.r = {
					from: t,
					to: n,
					d: 1,
					l: null,
					r: null
				}, Sn(e);
				C(t, e.from) < 0 && (e.from = t, e.l = null, e.d = o ? o.d + 1 : 1), 0 < C(n, e.to) && (e.to = n, e.r = null, e.d = e.l ? e.l.d + 1 : 1);
				t = !e.r;
				r && !e.l && Pn(e, r), o && t && Pn(e, o);
			}
		}
		function Pn(e, t) {
			kn(t) || function e(t, n) {
				var r = n.from, o = n.l, i = n.r;
				On(t, r, n.to), o && e(t, o), i && e(t, i);
			}(e, t);
		}
		function Kn(e, t) {
			var n = En(t), r = n.next();
			if (!r.done) for (var o = r.value, i = En(e), a = i.next(o.from), u = a.value; !r.done && !a.done;) {
				if (C(u.from, o.to) <= 0 && 0 <= C(u.to, o.from)) return !0;
				C(o.from, u.from) < 0 ? o = (r = n.next(u.from)).value : u = (a = i.next(o.from)).value;
			}
			return !1;
		}
		function En(e) {
			var n = kn(e) ? null : {
				s: 0,
				n: e
			};
			return { next: function(e) {
				for (var t = 0 < arguments.length; n;) switch (n.s) {
					case 0: if (n.s = 1, t) for (; n.n.l && C(e, n.n.from) < 0;) n = {
						up: n,
						n: n.n.l,
						s: 1
					};
					else for (; n.n.l;) n = {
						up: n,
						n: n.n.l,
						s: 1
					};
					case 1: if (n.s = 2, !t || C(e, n.n.to) <= 0) return {
						value: n.n,
						done: !1
					};
					case 2: if (n.n.r) {
						n.s = 3, n = {
							up: n,
							n: n.n.r,
							s: 0
						};
						continue;
					}
					case 3: n = n.up;
				}
				return { done: !0 };
			} };
		}
		function Sn(e) {
			var t, n, r, o = ((null == (o = e.r) ? void 0 : o.d) || 0) - ((null == (o = e.l) ? void 0 : o.d) || 0), o = 1 < o ? "r" : o < -1 ? "l" : "";
			o && (t = "r" == o ? "l" : "r", n = _({}, e), r = e[o], e.from = r.from, e.to = r.to, e[o] = r[o], n[o] = r[t], (e[t] = n).d = An(n)), e.d = An(e);
		}
		function An(e) {
			var t = e.r, e = e.l;
			return (t ? e ? Math.max(t.d, e.d) : t.d : e ? e.d : 0) + 1;
		}
		function Cn(t, n) {
			return O(n).forEach(function(e) {
				t[e] ? Pn(t[e], n[e]) : t[e] = function e(t) {
					var n, r, o = {};
					for (n in t) m(t, n) && (r = t[n], o[n] = !r || "object" != typeof r || J.has(r.constructor) ? r : e(r));
					return o;
				}(n[e]);
			}), t;
		}
		function jn(t, n) {
			return t.all || n.all || Object.keys(t).some(function(e) {
				return n[e] && Kn(n[e], t[e]);
			});
		}
		M(q.prototype, ((t = {
			add: function(e) {
				return Pn(this, e), this;
			},
			addKey: function(e) {
				return On(this, e, e), this;
			},
			addKeys: function(e) {
				var t = this;
				return e.forEach(function(e) {
					return On(t, e, e);
				}), this;
			},
			hasKey: function(e) {
				var t = En(this).next(e).value;
				return t && C(t.from, e) <= 0 && 0 <= C(t.to, e);
			}
		})[re] = function() {
			return En(this);
		}, t));
		var Tn = {}, In = {}, qn = !1;
		function Dn(e) {
			Cn(In, e), qn || (qn = !0, setTimeout(function() {
				qn = !1, Bn(In, !(In = {}));
			}, 0));
		}
		function Bn(e, t) {
			void 0 === t && (t = !1);
			var n = /* @__PURE__ */ new Set();
			if (e.all) for (var r = 0, o = Object.values(Tn); r < o.length; r++) Rn(u = o[r], e, n, t);
			else for (var i in e) {
				var a, u, i = /^idb\:\/\/(.*)\/(.*)\//.exec(i);
				i && (a = i[1], i = i[2], u = Tn["idb://".concat(a, "/").concat(i)]) && Rn(u, e, n, t);
			}
			n.forEach(function(e) {
				return e();
			});
		}
		function Rn(e, t, n, r) {
			for (var o = [], i = 0, a = Object.entries(e.queries.query); i < a.length; i++) {
				for (var u = a[i], s = u[0], c = [], l = 0, f = u[1]; l < f.length; l++) {
					var h = f[l];
					jn(t, h.obsSet) ? h.subscribers.forEach(function(e) {
						return n.add(e);
					}) : r && c.push(h);
				}
				r && o.push([s, c]);
			}
			if (r) for (var d = 0, p = o; d < p.length; d++) {
				var y = p[d], s = y[0], c = y[1];
				e.queries.query[s] = c;
			}
		}
		function Fn(h) {
			var d = h._state, r = h._deps.indexedDB;
			if (d.isBeingOpened || h.idbdb) return d.dbReadyPromise.then(function() {
				return d.dbOpenError ? S(d.dbOpenError) : h;
			});
			d.isBeingOpened = !0, d.dbOpenError = null, d.openComplete = !1;
			var t = d.openCanceller, p = Math.round(10 * h.verno), y = !1;
			function e() {
				if (d.openCanceller !== t) throw new k.DatabaseClosed("db.open() was cancelled");
			}
			function v() {
				return new K(function(c, n) {
					if (e(), !r) throw new k.MissingAPI();
					var l = h.name, f = d.autoSchema || !p ? r.open(l) : r.open(l, p);
					if (!f) throw new k.MissingAPI();
					f.onerror = I(n), f.onblocked = E(h._fireOnBlocked), f.onupgradeneeded = E(function(e) {
						var t;
						m = f.transaction, d.autoSchema && !h._options.allowEmptyDB ? (f.onerror = Ut, m.abort(), f.result.close(), (t = r.deleteDatabase(l)).onsuccess = t.onerror = E(function() {
							n(new k.NoSuchDatabase("Database ".concat(l, " doesnt exist")));
						})) : (m.onerror = I(n), t = e.oldVersion > Math.pow(2, 62) ? 0 : e.oldVersion, b = t < 1, h.idbdb = f.result, y && cn(h, m), sn(h, t / 10, m, n));
					}, n), f.onsuccess = E(function() {
						m = null;
						var e, t, n, r, o, i, a = h.idbdb = f.result, u = W(a.objectStoreNames);
						if (0 < u.length) try {
							var s = a.transaction(1 === (o = u).length ? o[0] : o, "readonly");
							if (d.autoSchema) i = a, r = s, (n = h).verno = i.version / 10, r = n._dbSchema = pn(0, i, r), n._storeNames = W(i.objectStoreNames, 0), on(n, [n._allTables], O(r), r);
							else if (yn(h, h._dbSchema, s), t = s, ((t = ln(pn(0, (e = h).idbdb, t), e._dbSchema)).add.length || t.change.some(function(e) {
								return e.add.length || e.change.length;
							})) && !y) return console.warn("Dexie SchemaDiff: Schema was extended without increasing the number passed to db.version(). Dexie will add missing parts and increment native version number to workaround this."), a.close(), p = a.version + 1, y = !0, c(v());
							rn(h, s);
						} catch (e) {}
						gn.add(h), a.onversionchange = E(function(e) {
							d.vcFired = !0, h.on("versionchange").fire(e);
						}), a.onclose = E(function() {
							h.close({ disableAutoOpen: !1 });
						}), b && (u = h._deps, o = l, _n(i = u.indexedDB) || o === ft || wn(i, u.IDBKeyRange).put({ name: o }).catch(g)), c();
					}, n);
				}).catch(function(e) {
					switch (null == e ? void 0 : e.name) {
						case "UnknownError":
							if (0 < d.PR1398_maxLoop) return d.PR1398_maxLoop--, console.warn("Dexie: Workaround for Chrome UnknownError on open()"), v();
							break;
						case "VersionError": if (0 < p) return p = 0, v();
					}
					return K.reject(e);
				});
			}
			var n, o = d.dbReadyResolve, m = null, b = !1;
			return K.race([t, ("undefined" == typeof navigator ? K.resolve() : !navigator.userAgentData && /Safari\//.test(navigator.userAgent) && !/Chrom(e|ium)\//.test(navigator.userAgent) && indexedDB.databases ? new Promise(function(e) {
				function t() {
					return indexedDB.databases().finally(e);
				}
				n = setInterval(t, 100), t();
			}).finally(function() {
				return clearInterval(n);
			}) : Promise.resolve()).then(v)]).then(function() {
				return e(), d.onReadyBeingFired = [], K.resolve(xn(function() {
					return h.on.ready.fire(h.vip);
				})).then(function e() {
					var t;
					if (0 < d.onReadyBeingFired.length) return t = d.onReadyBeingFired.reduce(ke, g), d.onReadyBeingFired = [], K.resolve(xn(function() {
						return t(h.vip);
					})).then(e);
				});
			}).finally(function() {
				d.openCanceller === t && (d.onReadyBeingFired = null, d.isBeingOpened = !1);
			}).catch(function(e) {
				d.dbOpenError = e;
				try {
					m && m.abort();
				} catch (e) {}
				return t === d.openCanceller && h._close(), S(e);
			}).finally(function() {
				d.openComplete = !0, o();
			}).then(function() {
				var n;
				return b && (n = {}, h.tables.forEach(function(t) {
					t.schema.indexes.forEach(function(e) {
						e.name && (n["idb://".concat(h.name, "/").concat(t.name, "/").concat(e.name)] = new q(-Infinity, [[[]]]));
					}), n["idb://".concat(h.name, "/").concat(t.name, "/")] = n["idb://".concat(h.name, "/").concat(t.name, "/:dels")] = new q(-Infinity, [[[]]]);
				}), Wt(zt).fire(n), Bn(n, !0)), h;
			});
		}
		function Nn(t) {
			function e(e) {
				return t.next(e);
			}
			var r = n(e), o = n(function(e) {
				return t.throw(e);
			});
			function n(n) {
				return function(e) {
					var e = n(e), t = e.value;
					return e.done ? t : t && "function" == typeof t.then ? t.then(r, o) : x(t) ? Promise.all(t).then(r, o) : r(t);
				};
			}
			return n(e)();
		}
		function Mn(e, t, n) {
			for (var r = x(e) ? e.slice() : [e], o = 0; o < n; ++o) r.push(t);
			return r;
		}
		var Ln = {
			stack: "dbcore",
			name: "VirtualIndexMiddleware",
			level: 1,
			create: function(l) {
				return _(_({}, l), { table: function(e) {
					var i = l.table(e), e = i.schema, u = {}, s = [];
					function c(e, t, n) {
						var r = en(e), o = u[r] = u[r] || [], i = null == e ? 0 : "string" == typeof e ? 1 : e.length, a = 0 < t, r = _(_({}, n), {
							name: a ? "".concat(r, "(virtual-from:").concat(n.name, ")") : n.name,
							lowLevelIndex: n,
							isVirtual: a,
							keyTail: t,
							keyLength: i,
							extractKey: Ht(e),
							unique: !a && n.unique
						});
						return o.push(r), r.isPrimaryKey || s.push(r), 1 < i && c(2 === i ? e[0] : e.slice(0, i - 1), t + 1, n), o.sort(function(e, t) {
							return e.keyTail - t.keyTail;
						}), r;
					}
					var t = c(e.primaryKey.keyPath, 0, e.primaryKey);
					u[":id"] = [t];
					for (var n = 0, r = e.indexes; n < r.length; n++) {
						var o = r[n];
						c(o.keyPath, 0, o);
					}
					function a(e) {
						var t, n = e.query.index;
						return n.isVirtual ? _(_({}, e), { query: {
							index: n.lowLevelIndex,
							range: (t = e.query.range, n = n.keyTail, {
								type: 1 === t.type ? 2 : t.type,
								lower: Mn(t.lower, t.lowerOpen ? l.MAX_KEY : l.MIN_KEY, n),
								lowerOpen: !0,
								upper: Mn(t.upper, t.upperOpen ? l.MIN_KEY : l.MAX_KEY, n),
								upperOpen: !0
							})
						} }) : e;
					}
					return _(_({}, i), {
						schema: _(_({}, e), {
							primaryKey: t,
							indexes: s,
							getIndexByKeyPath: function(e) {
								return (e = u[en(e)]) && e[0];
							}
						}),
						count: function(e) {
							return i.count(a(e));
						},
						query: function(e) {
							return i.query(a(e));
						},
						openCursor: function(t) {
							var e = t.query.index, r = e.keyTail, o = e.keyLength;
							return e.isVirtual ? i.openCursor(a(t)).then(function(e) {
								return e && n(e);
							}) : i.openCursor(t);
							function n(n) {
								return Object.create(n, {
									continue: { value: function(e) {
										null != e ? n.continue(Mn(e, t.reverse ? l.MAX_KEY : l.MIN_KEY, r)) : t.unique ? n.continue(n.key.slice(0, o).concat(t.reverse ? l.MIN_KEY : l.MAX_KEY, r)) : n.continue();
									} },
									continuePrimaryKey: { value: function(e, t) {
										n.continuePrimaryKey(Mn(e, l.MAX_KEY, r), t);
									} },
									primaryKey: { get: function() {
										return n.primaryKey;
									} },
									key: { get: function() {
										var e = n.key;
										return 1 === o ? e[0] : e.slice(0, o);
									} },
									value: { get: function() {
										return n.value;
									} }
								});
							}
						}
					});
				} });
			}
		};
		function Un(o, i, a, u) {
			return a = a || {}, u = u || "", O(o).forEach(function(e) {
				var t, n, r;
				m(i, e) ? (t = o[e], n = i[e], "object" == typeof t && "object" == typeof n && t && n ? (r = ne(t)) !== ne(n) ? a[u + e] = i[e] : "Object" === r ? Un(t, n, a, u + e + ".") : t !== n && (a[u + e] = i[e]) : t !== n && (a[u + e] = i[e])) : a[u + e] = void 0;
			}), O(i).forEach(function(e) {
				m(o, e) || (a[u + e] = i[e]);
			}), a;
		}
		function zn(e, t) {
			return "delete" === t.type ? t.keys : t.keys || t.values.map(e.extractKey);
		}
		var Vn = {
			stack: "dbcore",
			name: "HooksMiddleware",
			level: 2,
			create: function(e) {
				return _(_({}, e), { table: function(r) {
					var y = e.table(r), v = y.schema.primaryKey;
					return _(_({}, y), { mutate: function(e) {
						var t = P.trans, n = t.table(r).hook, h = n.deleting, d = n.creating, p = n.updating;
						switch (e.type) {
							case "add":
								if (d.fire === g) break;
								return t._promise("readwrite", function() {
									return a(e);
								}, !0);
							case "put":
								if (d.fire === g && p.fire === g) break;
								return t._promise("readwrite", function() {
									return a(e);
								}, !0);
							case "delete":
								if (h.fire === g) break;
								return t._promise("readwrite", function() {
									return a(e);
								}, !0);
							case "deleteRange":
								if (h.fire === g) break;
								return t._promise("readwrite", function() {
									return function n(r, o, i) {
										return y.query({
											trans: r,
											values: !1,
											query: {
												index: v,
												range: o
											},
											limit: i
										}).then(function(e) {
											var t = e.result;
											return a({
												type: "delete",
												keys: t,
												trans: r
											}).then(function(e) {
												return 0 < e.numFailures ? Promise.reject(e.failures[0]) : t.length < i ? {
													failures: [],
													numFailures: 0,
													lastResult: void 0
												} : n(r, _(_({}, o), {
													lower: t[t.length - 1],
													lowerOpen: !0
												}), i);
											});
										});
									}(e.trans, e.range, 1e4);
								}, !0);
						}
						return y.mutate(e);
						function a(c) {
							var e, t, n, l = P.trans, f = c.keys || zn(v, c);
							if (f) return "delete" !== (c = "add" === c.type || "put" === c.type ? _(_({}, c), { keys: f }) : _({}, c)).type && (c.values = R([], c.values, !0)), c.keys && (c.keys = R([], c.keys, !0)), e = y, n = f, ("add" === (t = c).type ? Promise.resolve([]) : e.getMany({
								trans: t.trans,
								keys: n,
								cache: "immutable"
							})).then(function(u) {
								var s = f.map(function(e, t) {
									var n, r, o, i = u[t], a = {
										onerror: null,
										onsuccess: null
									};
									return "delete" === c.type ? h.fire.call(a, e, i, l) : "add" === c.type || void 0 === i ? (n = d.fire.call(a, e, c.values[t], l), null == e && null != n && (c.keys[t] = e = n, v.outbound || b(c.values[t], v.keyPath, e))) : (n = Un(i, c.values[t]), (r = p.fire.call(a, n, e, i, l)) && (o = c.values[t], Object.keys(r).forEach(function(e) {
										m(o, e) ? o[e] = r[e] : b(o, e, r[e]);
									}))), a;
								});
								return y.mutate(c).then(function(e) {
									for (var t = e.failures, n = e.results, r = e.numFailures, e = e.lastResult, o = 0; o < f.length; ++o) {
										var i = (n || f)[o], a = s[o];
										null == i ? a.onerror && a.onerror(t[o]) : a.onsuccess && a.onsuccess("put" === c.type && u[o] ? c.values[o] : i);
									}
									return {
										failures: t,
										results: n,
										numFailures: r,
										lastResult: e
									};
								}).catch(function(t) {
									return s.forEach(function(e) {
										return e.onerror && e.onerror(t);
									}), Promise.reject(t);
								});
							});
							throw new Error("Keys missing");
						}
					} });
				} });
			}
		};
		function Wn(e, t, n) {
			try {
				if (!t) return null;
				if (t.keys.length < e.length) return null;
				for (var r = [], o = 0, i = 0; o < t.keys.length && i < e.length; ++o) 0 === C(t.keys[o], e[i]) && (r.push(n ? ee(t.values[o]) : t.values[o]), ++i);
				return r.length === e.length ? r : null;
			} catch (e) {
				return null;
			}
		}
		var Yn = {
			stack: "dbcore",
			level: -1,
			create: function(t) {
				return { table: function(e) {
					var n = t.table(e);
					return _(_({}, n), {
						getMany: function(t) {
							var e;
							return t.cache ? (e = Wn(t.keys, t.trans._cache, "clone" === t.cache)) ? K.resolve(e) : n.getMany(t).then(function(e) {
								return t.trans._cache = {
									keys: t.keys,
									values: "clone" === t.cache ? ee(e) : e
								}, e;
							}) : n.getMany(t);
						},
						mutate: function(e) {
							return "add" !== e.type && (e.trans._cache = null), n.mutate(e);
						}
					});
				} };
			}
		};
		function $n(e, t) {
			return "readonly" === e.trans.mode && !!e.subscr && !e.trans.explicit && "disabled" !== e.trans.db._options.cache && !t.schema.primaryKey.outbound;
		}
		function Qn(e, t) {
			switch (e) {
				case "query": return t.values && !t.unique;
				case "get":
				case "getMany":
				case "count":
				case "openCursor": return !1;
			}
		}
		var Gn = {
			stack: "dbcore",
			level: 0,
			name: "Observability",
			create: function(b) {
				var g = b.schema.name, w = new q(b.MIN_KEY, b.MAX_KEY);
				return _(_({}, b), {
					transaction: function(e, t, n) {
						if (P.subscr && "readonly" !== t) throw new k.ReadOnly("Readwrite transaction in liveQuery context. Querier source: ".concat(P.querier));
						return b.transaction(e, t, n);
					},
					table: function(d) {
						function e(e) {
							var t, e = e.query;
							return [t = e.index, new q(null != (t = (e = e.range).lower) ? t : b.MIN_KEY, null != (t = e.upper) ? t : b.MAX_KEY)];
						}
						var p = b.table(d), y = p.schema, v = y.primaryKey, t = y.indexes, c = v.extractKey, l = v.outbound, m = v.autoIncrement && t.filter(function(e) {
							return e.compound && e.keyPath.includes(v.keyPath);
						}), n = _(_({}, p), { mutate: function(a) {
							function u(e) {
								return e = "idb://".concat(g, "/").concat(d, "/").concat(e), n[e] || (n[e] = new q());
							}
							var e, i, s, t = a.trans, n = a.mutatedParts || (a.mutatedParts = {}), r = u(""), o = u(":dels"), c = a.type, l = "deleteRange" === a.type ? [a.range] : "delete" === a.type ? [a.keys] : a.values.length < 50 ? [zn(v, a).filter(function(e) {
								return e;
							}), a.values] : [], f = l[0], l = l[1], h = a.trans._cache;
							return x(f) ? (r.addKeys(f), (c = "delete" === c || f.length === l.length ? Wn(f, h) : null) || o.addKeys(f), (c || l) && (e = u, i = c, s = l, y.indexes.forEach(function(t) {
								var n = e(t.name || "");
								function r(e) {
									return null != e ? t.extractKey(e) : null;
								}
								function o(e) {
									t.multiEntry && x(e) ? e.forEach(function(e) {
										return n.addKey(e);
									}) : n.addKey(e);
								}
								(i || s).forEach(function(e, t) {
									var n = i && r(i[t]), t = s && r(s[t]);
									0 !== C(n, t) && (null != n && o(n), null != t) && o(t);
								});
							}))) : f ? (l = {
								from: null != (h = f.lower) ? h : b.MIN_KEY,
								to: null != (c = f.upper) ? c : b.MAX_KEY
							}, o.add(l), r.add(l)) : (r.add(w), o.add(w), y.indexes.forEach(function(e) {
								return u(e.name).add(w);
							})), p.mutate(a).then(function(i) {
								return !f || "add" !== a.type && "put" !== a.type || (r.addKeys(i.results), m && m.forEach(function(t) {
									for (var e = a.values.map(function(e) {
										return t.extractKey(e);
									}), n = t.keyPath.findIndex(function(e) {
										return e === v.keyPath;
									}), r = 0, o = i.results.length; r < o; ++r) e[r][n] = i.results[r];
									u(t.name).addKeys(e);
								})), t.mutatedParts = Cn(t.mutatedParts || {}, n), i;
							});
						} }), f = {
							get: function(e) {
								return [v, new q(e.key)];
							},
							getMany: function(e) {
								return [v, new q().addKeys(e.keys)];
							},
							count: e,
							query: e,
							openCursor: e
						};
						return O(f).forEach(function(s) {
							n[s] = function(o) {
								var e = P.subscr, t = !!e, n = $n(P, p) && Qn(s, o) ? o.obsSet = {} : e;
								if (t) {
									var i, e = function(e) {
										e = "idb://".concat(g, "/").concat(d, "/").concat(e);
										return n[e] || (n[e] = new q());
									}, a = e(""), u = e(":dels"), t = f[s](o), r = t[0], t = t[1];
									if (("query" === s && r.isPrimaryKey && !o.values ? u : e(r.name || "")).add(t), !r.isPrimaryKey) {
										if ("count" !== s) return i = "query" === s && l && o.values && p.query(_(_({}, o), { values: !1 })), p[s].apply(this, arguments).then(function(t) {
											if ("query" === s) {
												if (l && o.values) return i.then(function(e) {
													e = e.result;
													return a.addKeys(e), t;
												});
												var e = o.values ? t.result.map(c) : t.result;
												(o.values ? a : u).addKeys(e);
											} else {
												var n, r;
												if ("openCursor" === s) return r = o.values, (n = t) && Object.create(n, {
													key: { get: function() {
														return u.addKey(n.primaryKey), n.key;
													} },
													primaryKey: { get: function() {
														var e = n.primaryKey;
														return u.addKey(e), e;
													} },
													value: { get: function() {
														return r && a.addKey(n.primaryKey), n.value;
													} }
												});
											}
											return t;
										});
										u.add(w);
									}
								}
								return p[s].apply(this, arguments);
							};
						}), n;
					}
				});
			}
		};
		function Xn(e, t, n) {
			var r;
			return 0 === n.numFailures ? t : "deleteRange" === t.type || (r = t.keys ? t.keys.length : "values" in t && t.values ? t.values.length : 1, n.numFailures === r) ? null : (r = _({}, t), x(r.keys) && (r.keys = r.keys.filter(function(e, t) {
				return !(t in n.failures);
			})), "values" in r && x(r.values) && (r.values = r.values.filter(function(e, t) {
				return !(t in n.failures);
			})), r);
		}
		function Hn(e, t) {
			return n = e, (void 0 === (r = t).lower || (r.lowerOpen ? 0 < C(n, r.lower) : 0 <= C(n, r.lower))) && (n = e, void 0 === (r = t).upper || (r.upperOpen ? C(n, r.upper) < 0 : C(n, r.upper) <= 0));
			var n, r;
		}
		function Jn(e, d, t, n, r, o) {
			var i, p, y, v, m, a, u;
			return !t || 0 === t.length || (i = d.query.index, p = i.multiEntry, y = d.query.range, v = n.schema.primaryKey.extractKey, m = i.extractKey, a = (i.lowLevelIndex || i).extractKey, (n = t.reduce(function(e, t) {
				var n = e, r = [];
				if ("add" === t.type || "put" === t.type) for (var o = new q(), i = t.values.length - 1; 0 <= i; --i) {
					var a, u = t.values[i], s = v(u);
					!o.hasKey(s) && (a = m(u), p && x(a) ? a.some(function(e) {
						return Hn(e, y);
					}) : Hn(a, y)) && (o.addKey(s), r.push(u));
				}
				switch (t.type) {
					case "add":
						var c = new q().addKeys(d.values ? e.map(function(e) {
							return v(e);
						}) : e), n = e.concat(d.values ? r.filter(function(e) {
							e = v(e);
							return !c.hasKey(e) && (c.addKey(e), !0);
						}) : r.map(function(e) {
							return v(e);
						}).filter(function(e) {
							return !c.hasKey(e) && (c.addKey(e), !0);
						}));
						break;
					case "put":
						var l = new q().addKeys(t.values.map(function(e) {
							return v(e);
						}));
						n = e.filter(function(e) {
							return !l.hasKey(d.values ? v(e) : e);
						}).concat(d.values ? r : r.map(function(e) {
							return v(e);
						}));
						break;
					case "delete":
						var f = new q().addKeys(t.keys);
						n = e.filter(function(e) {
							return !f.hasKey(d.values ? v(e) : e);
						});
						break;
					case "deleteRange":
						var h = t.range;
						n = e.filter(function(e) {
							return !Hn(v(e), h);
						});
				}
				return n;
			}, e)) === e) ? e : (u = function(e, t) {
				return C(a(e), a(t)) || C(v(e), v(t));
			}, n.sort("prev" === d.direction || "prevunique" === d.direction ? function(e, t) {
				return u(t, e);
			} : u), d.limit && d.limit < Infinity && (n.length > d.limit ? n.length = d.limit : e.length === d.limit && n.length < d.limit && (r.dirty = !0)), o ? Object.freeze(n) : n);
		}
		function Zn(e, t) {
			return 0 === C(e.lower, t.lower) && 0 === C(e.upper, t.upper) && !!e.lowerOpen == !!t.lowerOpen && !!e.upperOpen == !!t.upperOpen;
		}
		function er(e, t) {
			return ((e, t, n, r) => {
				if (void 0 === e) return void 0 !== t ? -1 : 0;
				if (void 0 === t) return 1;
				if (0 === (e = C(e, t))) {
					if (n && r) return 0;
					if (n) return 1;
					if (r) return -1;
				}
				return e;
			})(e.lower, t.lower, e.lowerOpen, t.lowerOpen) <= 0 && 0 <= ((e, t, n, r) => {
				if (void 0 === e) return void 0 !== t ? 1 : 0;
				if (void 0 === t) return -1;
				if (0 === (e = C(e, t))) {
					if (n && r) return 0;
					if (n) return -1;
					if (r) return 1;
				}
				return e;
			})(e.upper, t.upper, e.upperOpen, t.upperOpen);
		}
		function tr(n, r, o, e) {
			n.subscribers.add(o), e.addEventListener("abort", function() {
				var e, t;
				n.subscribers.delete(o), 0 === n.subscribers.size && (e = n, t = r, setTimeout(function() {
					0 === e.subscribers.size && ie(t, e);
				}, 3e3));
			});
		}
		var nr = {
			stack: "dbcore",
			level: 0,
			name: "Cache",
			create: function(k) {
				var O = k.schema.name;
				return _(_({}, k), {
					transaction: function(g, w, e) {
						var _, t, x = k.transaction(g, w, e);
						return "readwrite" === w && (e = (_ = new AbortController()).signal, x.addEventListener("abort", (t = function(b) {
							return function() {
								if (_.abort(), "readwrite" === w) {
									for (var t = /* @__PURE__ */ new Set(), e = 0, n = g; e < n.length; e++) {
										var r = n[e], o = Tn["idb://".concat(O, "/").concat(r)];
										if (o) {
											var i = k.table(r), a = o.optimisticOps.filter(function(e) {
												return e.trans === x;
											});
											if (x._explicit && b && x.mutatedParts) for (var u = 0, s = Object.values(o.queries.query); u < s.length; u++) for (var c = 0, l = (d = s[u]).slice(); c < l.length; c++) jn((p = l[c]).obsSet, x.mutatedParts) && (ie(d, p), p.subscribers.forEach(function(e) {
												return t.add(e);
											}));
											else if (0 < a.length) {
												o.optimisticOps = o.optimisticOps.filter(function(e) {
													return e.trans !== x;
												});
												for (var f = 0, h = Object.values(o.queries.query); f < h.length; f++) for (var d, p, y, v = 0, m = (d = h[f]).slice(); v < m.length; v++) null != (p = m[v]).res && x.mutatedParts && (b && !p.dirty ? (y = Object.isFrozen(p.res), y = Jn(p.res, p.req, a, i, p, y), p.dirty ? (ie(d, p), p.subscribers.forEach(function(e) {
													return t.add(e);
												})) : y !== p.res && (p.res = y, p.promise = K.resolve({ result: y }))) : (p.dirty && ie(d, p), p.subscribers.forEach(function(e) {
													return t.add(e);
												})));
											}
										}
									}
									t.forEach(function(e) {
										return e();
									});
								}
							};
						})(!1), { signal: e }), x.addEventListener("error", t(!1), { signal: e }), x.addEventListener("complete", t(!0), { signal: e })), x;
					},
					table: function(s) {
						var c = k.table(s), o = c.schema.primaryKey;
						return _(_({}, c), {
							mutate: function(t) {
								var n, e = P.trans;
								return !o.outbound && "disabled" !== e.db._options.cache && !e.explicit && "readwrite" === e.idbtrans.mode && (n = Tn["idb://".concat(O, "/").concat(s)]) ? (e = c.mutate(t), "add" !== t.type && "put" !== t.type || !(50 <= t.values.length || zn(o, t).some(function(e) {
									return null == e;
								})) ? (n.optimisticOps.push(t), t.mutatedParts && Dn(t.mutatedParts), e.then(function(e) {
									0 < e.numFailures && (ie(n.optimisticOps, t), (e = Xn(0, t, e)) && n.optimisticOps.push(e), t.mutatedParts) && Dn(t.mutatedParts);
								}), e.catch(function() {
									ie(n.optimisticOps, t), t.mutatedParts && Dn(t.mutatedParts);
								})) : e.then(function(r) {
									var e = Xn(0, _(_({}, t), { values: t.values.map(function(e, t) {
										var n;
										return r.failures[t] ? e : (b(n = null != (n = o.keyPath) && n.includes(".") ? ee(e) : _({}, e), o.keyPath, r.results[t]), n);
									}) }), r);
									n.optimisticOps.push(e), queueMicrotask(function() {
										return t.mutatedParts && Dn(t.mutatedParts);
									});
								}), e) : c.mutate(t);
							},
							query: function(t) {
								var o, e, n, r, i, a, u;
								return $n(P, c) && Qn("query", t) ? (o = "immutable" === (null == (n = P.trans) ? void 0 : n.db._options.cache), e = (n = P).requery, n = n.signal, a = ((e, t, n, r) => {
									var o = Tn["idb://".concat(e, "/").concat(t)];
									if (!o) return [];
									if (!(e = o.queries[n])) return [
										null,
										!1,
										o,
										null
									];
									var i = e[(r.query ? r.query.index.name : null) || ""];
									if (!i) return [
										null,
										!1,
										o,
										null
									];
									switch (n) {
										case "query":
											var a = null != (u = r.direction) ? u : "next", u = i.find(function(e) {
												var t;
												return e.req.limit === r.limit && e.req.values === r.values && (null != (t = e.req.direction) ? t : "next") === a && Zn(e.req.query.range, r.query.range);
											});
											return u ? [
												u,
												!0,
												o,
												i
											] : [
												i.find(function(e) {
													var t;
													return ("limit" in e.req ? e.req.limit : Infinity) >= r.limit && (null != (t = e.req.direction) ? t : "next") === a && (!r.values || e.req.values) && er(e.req.query.range, r.query.range);
												}),
												!1,
												o,
												i
											];
										case "count":
											u = i.find(function(e) {
												return Zn(e.req.query.range, r.query.range);
											});
											return [
												u,
												!!u,
												o,
												i
											];
									}
								})(O, s, "query", t), u = a[0], r = a[2], i = a[3], u && a[1] ? u.obsSet = t.obsSet : (a = c.query(t).then(function(e) {
									var t = e.result;
									if (u && (u.res = t), o) {
										for (var n = 0, r = t.length; n < r; ++n) Object.freeze(t[n]);
										Object.freeze(t);
									} else e.result = ee(t);
									return e;
								}).catch(function(e) {
									return i && u && ie(i, u), Promise.reject(e);
								}), u = {
									obsSet: t.obsSet,
									promise: a,
									subscribers: /* @__PURE__ */ new Set(),
									type: "query",
									req: t,
									dirty: !1
								}, i ? i.push(u) : (i = [u], (r = r || (Tn["idb://".concat(O, "/").concat(s)] = {
									queries: {
										query: {},
										count: {}
									},
									objs: /* @__PURE__ */ new Map(),
									optimisticOps: [],
									unsignaledParts: {}
								})).queries.query[t.query.index.name || ""] = i)), tr(u, i, e, n), u.promise.then(function(e) {
									return { result: Jn(e.result, t, null == r ? void 0 : r.optimisticOps, c, u, o) };
								})) : c.query(t);
							}
						});
					}
				});
			}
		};
		function rr(e, r) {
			return new Proxy(e, { get: function(e, t, n) {
				return "db" === t ? r : Reflect.get(e, t, n);
			} });
		}
		D.prototype.version = function(t) {
			if (isNaN(t) || t < .1) throw new k.Type("Given version is not a positive number");
			if (t = Math.round(10 * t) / 10, this.idbdb || this._state.isBeingOpened) throw new k.Schema("Cannot add version when database is open");
			this.verno = Math.max(this.verno, t);
			var e = this._versions, n = e.filter(function(e) {
				return e._cfg.version === t;
			})[0];
			return n || (n = new this.Version(t), e.push(n), e.sort(un), n.stores({}), this._state.autoSchema = !1), n;
		}, D.prototype._whenReady = function(e) {
			var n = this;
			return this.idbdb && (this._state.openComplete || P.letThrough || this._vip) ? e() : new K(function(e, t) {
				if (n._state.openComplete) return t(new k.DatabaseClosed(n._state.dbOpenError));
				if (!n._state.isBeingOpened) {
					if (!n._state.autoOpen) return void t(new k.DatabaseClosed());
					n.open().catch(g);
				}
				n._state.dbReadyPromise.then(e, t);
			}).then(e);
		}, D.prototype.use = function(e) {
			var t = e.stack, n = e.create, r = e.level, e = e.name, o = (e && this.unuse({
				stack: t,
				name: e
			}), this._middlewares[t] || (this._middlewares[t] = []));
			return o.push({
				stack: t,
				create: n,
				level: null == r ? 10 : r,
				name: e
			}), o.sort(function(e, t) {
				return e.level - t.level;
			}), this;
		}, D.prototype.unuse = function(e) {
			var t = e.stack, n = e.name, r = e.create;
			return t && this._middlewares[t] && (this._middlewares[t] = this._middlewares[t].filter(function(e) {
				return r ? e.create !== r : !!n && e.name !== n;
			})), this;
		}, D.prototype.open = function() {
			var e = this;
			return at(s, function() {
				return Fn(e);
			});
		}, D.prototype._close = function() {
			this.on.close.fire(new CustomEvent("close"));
			var n = this._state;
			if (gn.remove(this), this.idbdb) {
				try {
					this.idbdb.close();
				} catch (e) {}
				this.idbdb = null;
			}
			n.isBeingOpened || (n.dbReadyPromise = new K(function(e) {
				n.dbReadyResolve = e;
			}), n.openCanceller = new K(function(e, t) {
				n.cancelOpen = t;
			}));
		}, D.prototype.close = function(e) {
			var e = (void 0 === e ? { disableAutoOpen: !0 } : e).disableAutoOpen, t = this._state;
			e ? (t.isBeingOpened && t.cancelOpen(new k.DatabaseClosed()), this._close(), t.autoOpen = !1, t.dbOpenError = new k.DatabaseClosed()) : (this._close(), t.autoOpen = this._options.autoOpen || t.isBeingOpened, t.openComplete = !1, t.dbOpenError = null);
		}, D.prototype.delete = function(n) {
			var o = this, i = (void 0 === n && (n = { disableAutoOpen: !0 }), 0 < arguments.length && "object" != typeof arguments[0]), a = this._state;
			return new K(function(r, t) {
				function e() {
					o.close(n);
					var e = o._deps.indexedDB.deleteDatabase(o.name);
					e.onsuccess = E(function() {
						var e = o._deps, t = o.name, n;
						_n(n = e.indexedDB) || t === ft || wn(n, e.IDBKeyRange).delete(t).catch(g), r();
					}), e.onerror = I(t), e.onblocked = o._fireOnBlocked;
				}
				if (i) throw new k.InvalidArgument("Invalid closeOptions argument to db.delete()");
				a.isBeingOpened ? a.dbReadyPromise.then(e) : e();
			});
		}, D.prototype.backendDB = function() {
			return this.idbdb;
		}, D.prototype.isOpen = function() {
			return null !== this.idbdb;
		}, D.prototype.hasBeenClosed = function() {
			var e = this._state.dbOpenError;
			return e && "DatabaseClosed" === e.name;
		}, D.prototype.hasFailed = function() {
			return null !== this._state.dbOpenError;
		}, D.prototype.dynamicallyOpened = function() {
			return this._state.autoSchema;
		}, Object.defineProperty(D.prototype, "tables", {
			get: function() {
				var t = this;
				return O(this._allTables).map(function(e) {
					return t._allTables[e];
				});
			},
			enumerable: !1,
			configurable: !0
		}), D.prototype.transaction = function() {
			var e = function(e, t, n) {
				var r = arguments.length;
				if (r < 2) throw new k.InvalidArgument("Too few arguments");
				for (var o = new Array(r - 1); --r;) o[r - 1] = arguments[r];
				return n = o.pop(), [
					e,
					H(o),
					n
				];
			}.apply(this, arguments);
			return this._transaction.apply(this, e);
		}, D.prototype._transaction = function(e, t, n) {
			var r, o, i = this, a = P.trans, u = (a && a.db === this && -1 === e.indexOf("!") || (a = null), -1 !== e.indexOf("?"));
			e = e.replace("!", "").replace("?", "");
			try {
				if (o = t.map(function(e) {
					e = e instanceof i.Table ? e.name : e;
					if ("string" != typeof e) throw new TypeError("Invalid table argument to Dexie.transaction(). Only Table or String are allowed");
					return e;
				}), "r" == e || e === ht) r = ht;
				else {
					if ("rw" != e && e != dt) throw new k.InvalidArgument("Invalid transaction mode: " + e);
					r = dt;
				}
				if (a) {
					if (a.mode === ht && r === dt) {
						if (!u) throw new k.SubTransaction("Cannot enter a sub-transaction with READWRITE mode when parent transaction is READONLY");
						a = null;
					}
					a && o.forEach(function(e) {
						if (a && -1 === a.storeNames.indexOf(e)) {
							if (!u) throw new k.SubTransaction("Table " + e + " not included in parent transaction.");
							a = null;
						}
					}), u && a && !a.active && (a = null);
				}
			} catch (n) {
				return a ? a._promise(null, function(e, t) {
					t(n);
				}) : S(n);
			}
			var s = function o(i, a, u, s, c) {
				return K.resolve().then(function() {
					var e = P.transless || P, t = i._createTransaction(a, u, i._dbSchema, s), e = (t.explicit = !0, {
						trans: t,
						transless: e
					});
					if (s) t.idbtrans = s.idbtrans;
					else try {
						t.create(), t.idbtrans._explicit = !0, i._state.PR1398_maxLoop = 3;
					} catch (e) {
						return e.name === de.InvalidState && i.isOpen() && 0 < --i._state.PR1398_maxLoop ? (console.warn("Dexie: Need to reopen db"), i.close({ disableAutoOpen: !1 }), i.open().then(function() {
							return o(i, a, u, null, c);
						})) : S(e);
					}
					var n, r = ue(c), e = (r && nt(), K.follow(function() {
						var e;
						(n = c.call(t, t)) && (r ? (e = w.bind(null, null), n.then(e, e)) : "function" == typeof n.next && "function" == typeof n.throw && (n = Nn(n)));
					}, e));
					return (n && "function" == typeof n.then ? K.resolve(n).then(function(e) {
						return t.active ? e : S(new k.PrematureCommit("Transaction committed too early. See http://bit.ly/2kdckMn"));
					}) : e.then(function() {
						return n;
					})).then(function(e) {
						return s && t._resolve(), t._completion.then(function() {
							return e;
						});
					}).catch(function(e) {
						return t._reject(e), S(e);
					});
				});
			}.bind(null, this, r, o, a, n);
			return a ? a._promise(r, s, "lock") : P.trans ? at(P.transless, function() {
				return i._whenReady(s);
			}) : this._whenReady(s);
		}, D.prototype.table = function(e) {
			if (m(this._allTables, e)) return this._allTables[e];
			throw new k.InvalidTable("Table ".concat(e, " does not exist"));
		};
		var y = D;
		function D(e, t) {
			var i, r, a, n, o, u = this, s = (this._middlewares = {}, this.verno = 0, D.dependencies), s = (this._options = t = _({
				addons: D.addons,
				autoOpen: !0,
				indexedDB: s.indexedDB,
				IDBKeyRange: s.IDBKeyRange,
				cache: "cloned",
				maxConnections: 1e3
			}, t), this._deps = {
				indexedDB: t.indexedDB,
				IDBKeyRange: t.IDBKeyRange
			}, t.addons), c = (this._dbSchema = {}, this._versions = [], this._storeNames = [], this._allTables = {}, this.idbdb = null, this._novip = this, {
				dbOpenError: null,
				isBeingOpened: !1,
				onReadyBeingFired: null,
				openComplete: !1,
				dbReadyResolve: g,
				dbReadyPromise: null,
				cancelOpen: g,
				openCanceller: null,
				autoSchema: !0,
				PR1398_maxLoop: 3,
				autoOpen: t.autoOpen
			}), l = (c.dbReadyPromise = new K(function(e) {
				c.dbReadyResolve = e;
			}), c.openCanceller = new K(function(e, t) {
				c.cancelOpen = t;
			}), this._state = c, this.name = e, this.on = Pt(this, "populate", "blocked", "versionchange", "close", { ready: [ke, g] }), this.once = function(n, r) {
				var o = function() {
					for (var e = [], t = 0; t < arguments.length; t++) e[t] = arguments[t];
					u.on(n).unsubscribe(o), r.apply(u, e);
				};
				return u.on(n, o);
			}, this.on.ready.subscribe = Y(this.on.ready.subscribe, function(o) {
				return function(n, r) {
					D.vip(function() {
						var t, e = u._state;
						e.openComplete ? (e.dbOpenError || K.resolve().then(n), r && o(n)) : e.onReadyBeingFired ? (e.onReadyBeingFired.push(n), r && o(n)) : (o(n), t = u, r || o(function e() {
							t.on.ready.unsubscribe(n), t.on.ready.unsubscribe(e);
						}));
					});
				};
			}), this.Collection = (i = this, Kt(qt.prototype, function(e, t) {
				this.db = i;
				var n = yt, r = null;
				if (t) try {
					n = t();
				} catch (e) {
					r = e;
				}
				var t = e._ctx, e = t.table, o = e.hook.reading.fire;
				this._ctx = {
					table: e,
					index: t.index,
					isPrimKey: !t.index || e.schema.primKey.keyPath && t.index === e.schema.primKey.name,
					range: n,
					keysOnly: !1,
					dir: "next",
					unique: "",
					algorithm: null,
					filter: null,
					replayFilter: null,
					justLimit: !0,
					isMatch: null,
					offset: 0,
					limit: Infinity,
					error: r,
					or: t.or,
					valueMapper: o !== ve ? o : null
				};
			})), this.Table = (r = this, Kt(Ot.prototype, function(e, t, n) {
				this.db = r, this._tx = n, this.name = e, this.schema = t, this.hook = r._allTables[e] ? r._allTables[e].hook : Pt(null, {
					creating: [ge, g],
					reading: [me, ve],
					updating: [_e, g],
					deleting: [we, g]
				});
			})), this.Transaction = (a = this, Kt(Yt.prototype, function(e, t, n, r, o) {
				var i = this;
				"readonly" !== e && t.forEach(function(e) {
					e = null == (e = n[e]) ? void 0 : e.yProps;
					e && (t = t.concat(e.map(function(e) {
						return e.updatesTable;
					})));
				}), this.db = a, this.mode = e, this.storeNames = t, this.schema = n, this.chromeTransactionDurability = r, this.idbtrans = null, this.on = Pt(this, "complete", "error", "abort"), this.parent = o || null, this.active = !0, this._reculock = 0, this._blockedFuncs = [], this._resolve = null, this._reject = null, this._waitingFor = null, this._waitingQueue = null, this._spinCount = 0, this._completion = new K(function(e, t) {
					i._resolve = e, i._reject = t;
				}), this._completion.then(function() {
					i.active = !1, i.on.complete.fire();
				}, function(e) {
					var t = i.active;
					return i.active = !1, i.on.error.fire(e), i.parent ? i.parent._reject(e) : t && i.idbtrans && i.idbtrans.abort(), S(e);
				});
			})), this.Version = (n = this, Kt(mn.prototype, function(e) {
				this.db = n, this._cfg = {
					version: e,
					storesSource: null,
					dbschema: {},
					tables: {},
					contentUpgrade: null
				};
			})), this.WhereClause = (o = this, Kt(Lt.prototype, function(e, t, n) {
				if (this.db = o, this._ctx = {
					table: e,
					index: ":id" === t ? null : t,
					or: n
				}, this._cmp = this._ascending = C, this._descending = function(e, t) {
					return C(t, e);
				}, this._max = function(e, t) {
					return 0 < C(e, t) ? e : t;
				}, this._min = function(e, t) {
					return C(e, t) < 0 ? e : t;
				}, this._IDBKeyRange = o._deps.IDBKeyRange, !this._IDBKeyRange) throw new k.MissingAPI();
			})), this.on("versionchange", function(e) {
				0 < e.newVersion ? console.warn("Another connection wants to upgrade database '".concat(u.name, "'. Closing db now to resume the upgrade.")) : console.warn("Another connection wants to delete database '".concat(u.name, "'. Closing db now to resume the delete request.")), u.close({ disableAutoOpen: !1 });
			}), this.on("blocked", function(e) {
				!e.newVersion || e.newVersion < e.oldVersion ? console.warn("Dexie.delete('".concat(u.name, "') was blocked")) : console.warn("Upgrade '".concat(u.name, "' blocked by other connection holding version ").concat(e.oldVersion / 10));
			}), this._maxKey = Xt(t.IDBKeyRange), this._createTransaction = function(e, t, n, r) {
				return new u.Transaction(e, t, n, u._options.chromeTransactionDurability, r);
			}, this._fireOnBlocked = function(t) {
				u.on("blocked").fire(t), gn.toArray().filter(function(e) {
					return e.name === u.name && e !== u && !e._state.vcFired;
				}).map(function(e) {
					return e.on("versionchange").fire(t);
				});
			}, this.use(Yn), this.use(nr), this.use(Gn), this.use(Ln), this.use(Vn), new Proxy(this, { get: function(e, t, n) {
				var r;
				return "_vip" === t || ("table" === t ? function(e) {
					return rr(u.table(e), l);
				} : (r = Reflect.get(e, t, n)) instanceof Ot ? rr(r, l) : "tables" === t ? r.map(function(e) {
					return rr(e, l);
				}) : "_createTransaction" === t ? function() {
					return rr(r.apply(this, arguments), l);
				} : r);
			} }));
			this.vip = l, s.forEach(function(e) {
				return e(u);
			});
		}
		var or, Se = "undefined" != typeof Symbol && "observable" in Symbol ? Symbol.observable : "@@observable", ir = (ar.prototype.subscribe = function(e, t, n) {
			return this._subscribe(e && "function" != typeof e ? e : {
				next: e,
				error: t,
				complete: n
			});
		}, ar.prototype[Se] = function() {
			return this;
		}, ar);
		function ar(e) {
			this._subscribe = e;
		}
		try {
			or = {
				indexedDB: f.indexedDB || f.mozIndexedDB || f.webkitIndexedDB || f.msIndexedDB,
				IDBKeyRange: f.IDBKeyRange || f.webkitIDBKeyRange
			};
		} catch (e) {
			or = {
				indexedDB: null,
				IDBKeyRange: null
			};
		}
		function ur(d) {
			var p, y = !1, e = new ir(function(r) {
				var o = ue(d);
				var i, a = !1, u = {}, s = {}, e = {
					get closed() {
						return a;
					},
					unsubscribe: function() {
						a || (a = !0, i && i.abort(), c && Wt.storagemutated.unsubscribe(h));
					}
				}, c = (r.start && r.start(e), !1), l = function() {
					return st(t);
				};
				function f() {
					return jn(s, u);
				}
				var h = function(e) {
					Cn(u, e), f() && l();
				}, t = function() {
					var t, n, e;
					!a && or.indexedDB && (u = {}, t = {}, i && i.abort(), i = new AbortController(), e = ((e) => {
						var t = $e();
						try {
							o && nt();
							var n = v(d, e);
							return n = o ? n.finally(w) : n;
						} finally {
							t && Qe();
						}
					})(n = {
						subscr: t,
						signal: i.signal,
						requery: l,
						querier: d,
						trans: null
					}), c || (Wt(zt, h), c = !0), Promise.resolve(e).then(function(e) {
						y = !0, p = e, a || n.signal.aborted || (f() || (s = t, f()) ? l() : (u = {}, st(function() {
							return !a && r.next && r.next(e);
						})));
					}, function(e) {
						y = !1, ["DatabaseClosedError", "AbortError"].includes(null == e ? void 0 : e.name) || a || st(function() {
							a || r.error && r.error(e);
						});
					}));
				};
				return setTimeout(l, 0), e;
			});
			return e.hasValue = function() {
				return y;
			}, e.getValue = function() {
				return p;
			}, e;
		}
		var sr = y;
		function cr(e) {
			var t = fr;
			try {
				fr = !0, Wt.storagemutated.fire(e), Bn(e, !0);
			} finally {
				fr = t;
			}
		}
		M(sr, _(_({}, e), {
			delete: function(e) {
				return new sr(e, { addons: [] }).delete();
			},
			exists: function(e) {
				return new sr(e, { addons: [] }).open().then(function(e) {
					return e.close(), !0;
				}).catch("NoSuchDatabaseError", function() {
					return !1;
				});
			},
			getDatabaseNames: function(e) {
				try {
					return t = sr.dependencies, n = t.indexedDB, t = t.IDBKeyRange, (_n(n) ? Promise.resolve(n.databases()).then(function(e) {
						return e.map(function(e) {
							return e.name;
						}).filter(function(e) {
							return e !== ft;
						});
					}) : wn(n, t).toCollection().primaryKeys()).then(e);
				} catch (e) {
					return S(new k.MissingAPI());
				}
				var t, n;
			},
			defineClass: function() {
				return function(e) {
					a(this, e);
				};
			},
			ignoreTransaction: function(e) {
				return P.trans ? at(P.transless || s, e) : e();
			},
			vip: xn,
			async: function(t) {
				return function() {
					try {
						var e = Nn(t.apply(this, arguments));
						return e && "function" == typeof e.then ? e : K.resolve(e);
					} catch (e) {
						return S(e);
					}
				};
			},
			spawn: function(e, t, n) {
				try {
					var r = Nn(e.apply(n, t || []));
					return r && "function" == typeof r.then ? r : K.resolve(r);
				} catch (e) {
					return S(e);
				}
			},
			currentTransaction: { get: function() {
				return P.trans || null;
			} },
			waitFor: function(e, t) {
				e = K.resolve("function" == typeof e ? sr.ignoreTransaction(e) : e).timeout(t || 6e4);
				return P.trans ? P.trans.waitFor(e) : e;
			},
			Promise: K,
			debug: {
				get: function() {
					return l;
				},
				set: function(e) {
					Oe(e);
				}
			},
			derive: U,
			extend: a,
			props: M,
			override: Y,
			Events: Pt,
			on: Wt,
			liveQuery: ur,
			extendObservabilitySet: Cn,
			getByKeyPath: c,
			setByKeyPath: b,
			delByKeyPath: function(t, e) {
				"string" == typeof e ? b(t, e, void 0) : "length" in e && [].map.call(e, function(e) {
					b(t, e, void 0);
				});
			},
			shallowClone: G,
			deepClone: ee,
			getObjectDiff: Un,
			cmp: C,
			asap: Q,
			minKey: -Infinity,
			addons: [],
			connections: { get: gn.toArray },
			errnames: de,
			dependencies: or,
			cache: Tn,
			semVer: "4.4.2",
			version: "4.4.2".split(".").map(function(e) {
				return parseInt(e);
			}).reduce(function(e, t, n) {
				return e + t / Math.pow(10, 2 * n);
			})
		})), sr.maxKey = Xt(sr.dependencies.IDBKeyRange), "undefined" != typeof dispatchEvent && "undefined" != typeof addEventListener && (Wt(zt, function(e) {
			fr || (e = new CustomEvent(Vt, { detail: e }), fr = !0, dispatchEvent(e), fr = !1);
		}), addEventListener(Vt, function(e) {
			e = e.detail;
			fr || cr(e);
		}));
		var lr, fr = !1, hr = function() {};
		return "undefined" != typeof BroadcastChannel && ((hr = function() {
			(lr = new BroadcastChannel(Vt)).onmessage = function(e) {
				return e.data && cr(e.data);
			};
		})(), "function" == typeof lr.unref && lr.unref(), Wt(zt, function(e) {
			fr || lr.postMessage(e);
		})), "undefined" != typeof addEventListener && (addEventListener("pagehide", function(e) {
			if (!y.disableBfCache && e.persisted) {
				l && console.debug("Dexie: handling persisted pagehide"), lr?.close();
				for (var t = 0, n = gn.toArray(); t < n.length; t++) n[t].close({ disableAutoOpen: !1 });
			}
		}), addEventListener("pageshow", function(e) {
			!y.disableBfCache && e.persisted && (l && console.debug("Dexie: handling persisted pageshow"), hr(), cr({ all: new q(-Infinity, [[]]) }));
		})), K.rejectionMapper = function(e, t) {
			return !e || e instanceof ce || e instanceof TypeError || e instanceof SyntaxError || !e.name || !ye[e.name] ? e : (t = new ye[e.name](t || e.message, e), "stack" in e && u(t, "stack", { get: function() {
				return this.inner.stack;
			} }), t);
		}, Oe(l), _(y, Object.freeze({
			__proto__: null,
			DEFAULT_MAX_CONNECTIONS: 1e3,
			Dexie: y,
			Entity: mt,
			PropModification: _t,
			RangeSet: q,
			add: function(e) {
				return new _t({ add: e });
			},
			cmp: C,
			default: y,
			liveQuery: ur,
			mergeRanges: Pn,
			rangesOverlap: Kn,
			remove: function(e) {
				return new _t({ remove: e });
			},
			replacePrefix: function(e, t) {
				return new _t({ replacePrefix: [e, t] });
			}
		}), { default: y }), y;
	});
})))(), 1);
var DexieSymbol = Symbol.for("Dexie");
var Dexie = globalThis[DexieSymbol] || (globalThis[DexieSymbol] = import_dexie_min.default);
if (import_dexie_min.default.semVer !== Dexie.semVer) throw new Error(`Two different versions of Dexie loaded in the same app: ${import_dexie_min.default.semVer} and ${Dexie.semVer}`);
var { liveQuery, mergeRanges, rangesOverlap, RangeSet, cmp, Entity, PropModification, replacePrefix, add, remove, DexieYProvider } = Dexie;
//#endregion
//#region src/lib/db.ts
var AdvancedPlanDB = class extends Dexie {
	category_groups;
	categories;
	monthly_budgets;
	monthly_metadata;
	sync_queue;
	custom_sort_orders;
	transactions;
	subtransactions;
	scheduled_transactions;
	scheduled_subtransactions;
	constructor() {
		super("AdvancedPlanDB");
		this.version(4).stores({
			category_groups: "group_id",
			categories: "category_id, group_id",
			monthly_budgets: "[category_id+month], category_id, month",
			sync_queue: "++id, status, [category_id+month]",
			monthly_metadata: "month",
			custom_sort_orders: "[budget_id+item_id], budget_id",
			transactions: "id, category_id, date",
			subtransactions: "id, transaction_id, category_id"
		});
		this.version(5).stores({
			category_groups: "group_id",
			categories: "category_id, group_id",
			monthly_budgets: "[category_id+month], category_id, month",
			sync_queue: "++id, status, [category_id+month]",
			monthly_metadata: "month",
			custom_sort_orders: "[budget_id+item_id], budget_id",
			transactions: "id, category_id, date",
			subtransactions: "id, transaction_id, category_id",
			scheduled_transactions: "id, category_id, date",
			scheduled_subtransactions: "id, transaction_id, category_id"
		});
		this.version(6).stores({ monthly_metadata: null });
		this.version(7).stores({
			category_groups: "group_id, budget_id",
			categories: "category_id, group_id, budget_id",
			monthly_budgets: "[category_id+month], budget_id, [budget_id+month], category_id, month",
			sync_queue: "++id, status, [category_id+month], budget_id",
			monthly_metadata: "id, budget_id, month, [budget_id+month]",
			custom_sort_orders: "[budget_id+item_id], budget_id",
			transactions: "id, category_id, date, budget_id, [budget_id+date]",
			subtransactions: "id, transaction_id, category_id, budget_id",
			scheduled_transactions: "id, category_id, date, budget_id, [budget_id+date]",
			scheduled_subtransactions: "id, transaction_id, category_id, budget_id"
		}).upgrade(async (tx) => {
			const fallbackBudgetId = typeof localStorage !== "undefined" && (localStorage.getItem("ynab_active_budget_id") || localStorage.getItem("ynab_budget_id")) || "";
			if (fallbackBudgetId) await Promise.all([
				tx.table("category_groups").toCollection().modify((g) => {
					if (!g.budget_id) g.budget_id = fallbackBudgetId;
				}),
				tx.table("categories").toCollection().modify((c) => {
					if (!c.budget_id) c.budget_id = fallbackBudgetId;
				}),
				tx.table("monthly_budgets").toCollection().modify((b) => {
					if (!b.budget_id) b.budget_id = fallbackBudgetId;
				}),
				tx.table("transactions").toCollection().modify((t) => {
					if (!t.budget_id) t.budget_id = fallbackBudgetId;
				}),
				tx.table("subtransactions").toCollection().modify((st) => {
					if (!st.budget_id) st.budget_id = fallbackBudgetId;
				}),
				tx.table("scheduled_transactions").toCollection().modify((st) => {
					if (!st.budget_id) st.budget_id = fallbackBudgetId;
				}),
				tx.table("scheduled_subtransactions").toCollection().modify((sst) => {
					if (!sst.budget_id) sst.budget_id = fallbackBudgetId;
				}),
				tx.table("sync_queue").toCollection().modify((sq) => {
					if (!sq.budget_id) sq.budget_id = fallbackBudgetId;
				})
			]);
		});
	}
};
var db = new AdvancedPlanDB();
Dexie.delete("YNABCompanionDB");
//#endregion
//#region src/extension/app-env-stub.ts
var browser = typeof window !== "undefined";
//#endregion
//#region src/lib/utils.ts
function getCurrencyFormat() {
	if (typeof window !== "undefined") {
		const saved = localStorage.getItem("ynab_currency_format");
		if (saved) try {
			return JSON.parse(saved);
		} catch {}
	}
	return {
		iso_code: "USD",
		example_format: "123,456.78",
		decimal_digits: 2,
		decimal_separator: ".",
		symbol_first: true,
		group_separator: ",",
		currency_symbol: "$",
		display_symbol: true
	};
}
function safeEvaluate(expr) {
	let i = 0;
	function peek() {
		return expr[i];
	}
	function consume() {
		return expr[i++];
	}
	function parseExpression() {
		let result = parseTerm();
		while (peek() === "+" || peek() === "-") {
			const op = consume();
			const term = parseTerm();
			if (op === "+") result += term;
			else result -= term;
		}
		return result;
	}
	function parseTerm() {
		let result = parseFactor();
		while (peek() === "*" || peek() === "/") {
			const op = consume();
			const factor = parseFactor();
			if (op === "*") result *= factor;
			else {
				if (factor === 0) throw new Error("Division by zero");
				result /= factor;
			}
		}
		return result;
	}
	function parseFactor() {
		if (peek() === "(") {
			consume();
			const result = parseExpression();
			if (peek() === ")") consume();
			return result;
		}
		let numStr = "";
		if (peek() === "-") numStr += consume();
		else if (peek() === "+") consume();
		while (peek() !== void 0 && /[0-9.]/.test(peek())) numStr += consume();
		const num = parseFloat(numStr);
		if (isNaN(num)) throw new Error("Invalid number");
		return num;
	}
	const val = parseExpression();
	if (i < expr.length) throw new Error("Invalid character or expression");
	return val;
}
function evaluateMathExpression(expr) {
	if (!expr) return null;
	let cleanExpr = expr.replace(/\s+/g, "").replace(/,/g, "").replace(/\$/g, "");
	if (!/^[0-9.+\-*/()]+$/.test(cleanExpr)) return null;
	cleanExpr = cleanExpr.replace(/[\+\-\*\/]+$/, "");
	if (cleanExpr === "") return null;
	try {
		const result = safeEvaluate(cleanExpr);
		if (typeof result === "number") {
			if (isNaN(result) || !isFinite(result)) return NaN;
			return result;
		}
	} catch (e) {
		if (e?.message === "Division by zero") return NaN;
	}
	return null;
}
function formatCurrency(val, minDec, maxDec) {
	if (val === null || val === void 0) val = 0;
	else if (typeof val === "string" && isNaN(Number(val))) {
		const evaluated = evaluateMathExpression(val);
		if (evaluated !== null && !isNaN(evaluated)) val = evaluated;
		else val = 0;
	} else if (isNaN(Number(val))) val = 0;
	let num = Number(val);
	if (Math.abs(num) < .005) num = 0;
	const fmt = getCurrencyFormat();
	const decimalDigits = maxDec !== void 0 ? maxDec : fmt.decimal_digits ?? 2;
	let parts = num.toFixed(decimalDigits).split(".");
	let integerPart = parts[0];
	const decimalPart = parts[1] || "";
	const absInt = Math.abs(Number(integerPart)).toString();
	let formattedInt = "";
	let count = 0;
	for (let i = absInt.length - 1; i >= 0; i--) {
		formattedInt = absInt[i] + formattedInt;
		count++;
		if (count % 3 === 0 && i > 0) formattedInt = fmt.group_separator + formattedInt;
	}
	if (num < 0) formattedInt = "-" + formattedInt;
	let result = formattedInt;
	if (decimalDigits > 0 && decimalPart) result += fmt.decimal_separator + decimalPart;
	return result;
}
function formatCurrencyWithSymbol(val) {
	if (val === null || val === void 0 || isNaN(Number(val))) val = 0;
	const numVal = Number(val);
	const isNegative = numVal < 0 || numVal === 0 && 1 / numVal === -Infinity;
	const fmt = getCurrencyFormat();
	const formattedNum = formatCurrency(Math.abs(numVal));
	if (!fmt.display_symbol) return isNegative ? "-" + formattedNum : formattedNum;
	let result = "";
	if (fmt.symbol_first) result = `${fmt.currency_symbol}${formattedNum}`;
	else result = `${formattedNum}${fmt.currency_symbol}`;
	if (isNegative) result = "-" + result;
	return result;
}
function formatMonthHeader(dateStr) {
	if (!dateStr) return "";
	const [year, month] = dateStr.split("-");
	return `${[
		"Jan",
		"Feb",
		"Mar",
		"Apr",
		"May",
		"Jun",
		"Jul",
		"Aug",
		"Sep",
		"Oct",
		"Nov",
		"Dec"
	][parseInt(month) - 1]} ${year}`;
}
var START_MARKER = "--- YNAB Advanced Plan Settings ---";
var END_MARKER = "-----------------------------------";
function parseCategoryNote(fullNote) {
	const settings = { events: [] };
	if (!fullNote) return {
		userNote: "",
		settings
	};
	let startIdx = fullNote.indexOf(START_MARKER);
	let markerLength = 35;
	if (startIdx === -1) {
		startIdx = fullNote.indexOf("--- YNAB Companion App Settings ---");
		markerLength = 35;
	}
	const endIdx = fullNote.indexOf(END_MARKER);
	if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
		const userNote = (fullNote.slice(0, startIdx) + fullNote.slice(endIdx + 35)).trim();
		fullNote.slice(startIdx + markerLength, endIdx).split(/\r?\n/).forEach((line) => {
			const activeMatch = line.match(/^\s*Group Budget Active\s+(\d{4}-\d{2})\s*:\s*([\d\.]+)\s*$/i);
			if (activeMatch) {
				const month = activeMatch[1];
				const amount = parseFloat(activeMatch[2]);
				if (!isNaN(amount)) settings.events.push({
					type: "active",
					month,
					amount
				});
				return;
			}
			const disabledMatch = line.match(/^\s*Group Budget Disabled\s+(\d{4}-\d{2})\s*$/i);
			if (disabledMatch) {
				const month = disabledMatch[1];
				settings.events.push({
					type: "disabled",
					month
				});
				return;
			}
			const groupNoteMatch = line.match(/^\s*Group Note\s*:\s*(.*)\s*$/i);
			if (groupNoteMatch) {
				settings.groupNote = groupNoteMatch[1];
				return;
			}
			const groupTargetTypeMatch = line.match(/^\s*Group Target Type\s*:\s*(.*)\s*$/i);
			if (groupTargetTypeMatch) {
				settings.groupTargetType = groupTargetTypeMatch[1].trim();
				return;
			}
			const groupTargetAmountMatch = line.match(/^\s*Group Target Amount\s*:\s*([\d\.]+)\s*$/i);
			if (groupTargetAmountMatch) {
				settings.groupTargetAmount = parseFloat(groupTargetAmountMatch[1]);
				return;
			}
			const groupTargetMonthMatch = line.match(/^\s*Group Target Month\s*:\s*(.*)\s*$/i);
			if (groupTargetMonthMatch) {
				settings.groupTargetMonth = groupTargetMonthMatch[1].trim();
				return;
			}
			const groupTargetNeedsWholeAmountMatch = line.match(/^\s*Group Target Needs Whole Amount\s*:\s*(true|false)\s*$/i);
			if (groupTargetNeedsWholeAmountMatch) {
				settings.groupTargetNeedsWholeAmount = groupTargetNeedsWholeAmountMatch[1].toLowerCase() === "true";
				return;
			}
		});
		settings.events.sort((a, b) => a.month.localeCompare(b.month));
		return {
			userNote,
			settings
		};
	}
	return {
		userNote: fullNote.trim(),
		settings
	};
}
function formatCategoryNote(userNote, settings) {
	const trimmedUser = userNote.trim();
	if (settings.events.length === 0 && !settings.groupNote && !settings.groupTargetType && settings.groupTargetAmount === void 0 && !settings.groupTargetMonth && settings.groupTargetNeedsWholeAmount === void 0) return trimmedUser;
	settings.events.sort((a, b) => a.month.localeCompare(b.month));
	const settingsLines = settings.events.map((event) => {
		if (event.type === "active") return `Group Budget Active ${event.month}: ${event.amount.toFixed(2)}`;
		else return `Group Budget Disabled ${event.month}`;
	});
	if (settings.groupNote !== void 0 && settings.groupNote !== null) settingsLines.push(`Group Note: ${settings.groupNote}`);
	if (settings.groupTargetType) settingsLines.push(`Group Target Type: ${settings.groupTargetType}`);
	if (settings.groupTargetAmount !== void 0 && settings.groupTargetAmount !== null) settingsLines.push(`Group Target Amount: ${settings.groupTargetAmount.toFixed(2)}`);
	if (settings.groupTargetMonth) settingsLines.push(`Group Target Month: ${settings.groupTargetMonth}`);
	if (settings.groupTargetNeedsWholeAmount !== void 0 && settings.groupTargetNeedsWholeAmount !== null) settingsLines.push(`Group Target Needs Whole Amount: ${settings.groupTargetNeedsWholeAmount}`);
	const settingsBlock = `\n\n${START_MARKER}\n${settingsLines.join("\n")}\n${END_MARKER}`;
	return trimmedUser ? `${trimmedUser}${settingsBlock}` : settingsBlock;
}
function getGroupBudgetStatus(settings, monthDbStr) {
	const searchMonth = monthDbStr.slice(0, 7);
	let lastEvent = null;
	for (const event of settings.events) if (event.month.localeCompare(searchMonth) <= 0) lastEvent = event;
	else break;
	if (lastEvent && lastEvent.type === "active") return {
		active: true,
		amount: lastEvent.month === searchMonth ? lastEvent.amount !== void 0 ? lastEvent.amount : null : null
	};
	return {
		active: false,
		amount: null
	};
}
function getGroupCompanionSettings(groupCategories) {
	let groupNote = "";
	let groupTargetType = null;
	let groupTargetAmount = null;
	let groupTargetMonth = null;
	let groupTargetNeedsWholeAmount = null;
	for (const cat of groupCategories) {
		const parsed = parseCategoryNote(cat.note);
		if (parsed.settings.groupNote) groupNote = parsed.settings.groupNote;
		if (parsed.settings.groupTargetType) groupTargetType = parsed.settings.groupTargetType;
		if (parsed.settings.groupTargetAmount !== void 0 && parsed.settings.groupTargetAmount !== null) groupTargetAmount = parsed.settings.groupTargetAmount;
		if (parsed.settings.groupTargetMonth) groupTargetMonth = parsed.settings.groupTargetMonth;
		if (parsed.settings.groupTargetNeedsWholeAmount !== void 0 && parsed.settings.groupTargetNeedsWholeAmount !== null) groupTargetNeedsWholeAmount = parsed.settings.groupTargetNeedsWholeAmount;
	}
	return {
		groupNote,
		groupTargetType,
		groupTargetAmount,
		groupTargetMonth,
		groupTargetNeedsWholeAmount
	};
}
//#endregion
//#region src/lib/services/history.svelte.ts
var HistoryManager = class {
	#_canUndo = /* @__PURE__ */ state(false);
	get _canUndo() {
		return get(this.#_canUndo);
	}
	set _canUndo(value) {
		set(this.#_canUndo, value, true);
	}
	#_canRedo = /* @__PURE__ */ state(false);
	get _canRedo() {
		return get(this.#_canRedo);
	}
	set _canRedo(value) {
		set(this.#_canRedo, value, true);
	}
	get canUndo() {
		return this._canUndo;
	}
	get canRedo() {
		return this._canRedo;
	}
	get isApplying() {
		return false;
	}
	setUndoRedoState(canUndo, canRedo) {
		this._canUndo = canUndo;
		this._canRedo = canRedo;
	}
	pushAction(action) {}
	async undo() {
		if (!this.canUndo) return;
		window.postMessage({
			namespace: "YNAB_EXT_DELTA_SYNC",
			type: "TRIGGER_NATIVE_UNDO"
		}, "*");
	}
	async redo() {
		if (!this.canRedo) return;
		window.postMessage({
			namespace: "YNAB_EXT_DELTA_SYNC",
			type: "TRIGGER_NATIVE_REDO"
		}, "*");
	}
	clear() {}
};
var historyManager = new HistoryManager();
//#endregion
//#region node_modules/svelte/src/reactivity/map.js
/** @import { Source } from '#client' */
/**
* A reactive version of the built-in [`Map`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Map) object.
* Reading contents of the map (by iterating, or by reading `map.size` or calling `map.get(...)` or `map.has(...)` as in the [tic-tac-toe example](https://svelte.dev/playground/0b0ff4aa49c9443f9b47fe5203c78293) below) in an [effect](https://svelte.dev/docs/svelte/$effect) or [derived](https://svelte.dev/docs/svelte/$derived)
* will cause it to be re-evaluated as necessary when the map is updated.
*
* Note that values in a reactive map are _not_ made [deeply reactive](https://svelte.dev/docs/svelte/$state#Deep-state).
*
* ```svelte
* <script>
* 	import { SvelteMap } from 'svelte/reactivity';
* 	import { result } from './game.js';
*
* 	let board = new SvelteMap();
* 	let player = $state('x');
* 	let winner = $derived(result(board));
*
* 	function reset() {
* 		player = 'x';
* 		board.clear();
* 	}
* <\/script>
*
* <div class="board">
* 	{#each Array(9), i}
* 		<button
* 			disabled={board.has(i) || winner}
* 			onclick={() => {
* 				board.set(i, player);
* 				player = player === 'x' ? 'o' : 'x';
* 			}}
* 		>{board.get(i)}</button>
* 	{/each}
* </div>
*
* {#if winner}
* 	<p>{winner} wins!</p>
* 	<button onclick={reset}>reset</button>
* {:else}
* 	<p>{player} is next</p>
* {/if}
* ```
*
* @template K
* @template V
* @extends {Map<K, V>}
*/
var SvelteMap = class extends Map {
	/** @type {Map<K, Source<number>>} */
	#sources = /* @__PURE__ */ new Map();
	#version = /* @__PURE__ */ state(0);
	#size = /* @__PURE__ */ state(0);
	#update_version = update_version || -1;
	/**
	* @param {Iterable<readonly [K, V]> | null | undefined} [value]
	*/
	constructor(value) {
		super();
		if (value) {
			for (var [key, v] of value) super.set(key, v);
			this.#size.v = super.size;
		}
	}
	/**
	* If the source is being created inside the same reaction as the SvelteMap instance,
	* we use `state` so that it will not be a dependency of the reaction. Otherwise we
	* use `source` so it will be.
	*
	* @template T
	* @param {T} value
	* @returns {Source<T>}
	*/
	#source(value) {
		return update_version === this.#update_version ? /* @__PURE__ */ state(value) : source(value);
	}
	/** @param {K} key */
	has(key) {
		var sources = this.#sources;
		var s = sources.get(key);
		if (s === void 0) if (super.has(key)) {
			s = this.#source(0);
			sources.set(key, s);
		} else {
			get(this.#version);
			return false;
		}
		get(s);
		return true;
	}
	/**
	* @param {(value: V, key: K, map: Map<K, V>) => void} callbackfn
	* @param {any} [this_arg]
	*/
	forEach(callbackfn, this_arg) {
		this.#read_all();
		super.forEach(callbackfn, this_arg);
	}
	/** @param {K} key */
	get(key) {
		var sources = this.#sources;
		var s = sources.get(key);
		if (s === void 0) if (super.has(key)) {
			s = this.#source(0);
			sources.set(key, s);
		} else {
			get(this.#version);
			return;
		}
		get(s);
		return super.get(key);
	}
	/**
	* @param {K} key
	* @param {V} value
	* */
	set(key, value) {
		var sources = this.#sources;
		var s = sources.get(key);
		var prev_res = super.get(key);
		var res = super.set(key, value);
		var version = this.#version;
		if (s === void 0) {
			s = this.#source(0);
			sources.set(key, s);
			set(this.#size, super.size);
			increment(version);
		} else if (prev_res !== value) {
			increment(s);
			var v_reactions = version.reactions === null ? null : new Set(version.reactions);
			if (v_reactions === null || !s.reactions?.every((r) => v_reactions.has(r))) increment(version);
		}
		return res;
	}
	/** @param {K} key */
	delete(key) {
		var sources = this.#sources;
		var s = sources.get(key);
		var res = super.delete(key);
		if (s !== void 0) {
			sources.delete(key);
			set(s, -1);
		}
		if (res) {
			set(this.#size, super.size);
			increment(this.#version);
		}
		return res;
	}
	clear() {
		if (super.size === 0) return;
		super.clear();
		var sources = this.#sources;
		set(this.#size, 0);
		for (var s of sources.values()) set(s, -1);
		increment(this.#version);
		sources.clear();
	}
	#read_all() {
		get(this.#version);
		var sources = this.#sources;
		if (this.#size.v !== sources.size) {
			for (var key of super.keys()) if (!sources.has(key)) {
				var s = this.#source(0);
				sources.set(key, s);
			}
		}
		for ([, s] of this.#sources) get(s);
	}
	keys() {
		get(this.#version);
		return super.keys();
	}
	values() {
		this.#read_all();
		return super.values();
	}
	entries() {
		this.#read_all();
		return super.entries();
	}
	[Symbol.iterator]() {
		return this.entries();
	}
	get size() {
		get(this.#size);
		return super.size;
	}
};
//#endregion
//#region \0vite/preload-helper.js
var scriptRel = "modulepreload";
var assetsURL = function(dep) {
	return "/" + dep;
};
var seen = {};
var __vitePreload = function preload(baseModule, deps, importerUrl) {
	let promise = Promise.resolve();
	if (deps && deps.length > 0) {
		const links = document.getElementsByTagName("link");
		const cspNonceMeta = document.querySelector("meta[property=csp-nonce]");
		const cspNonce = cspNonceMeta?.nonce || cspNonceMeta?.getAttribute("nonce");
		function allSettled(promises) {
			return Promise.all(promises.map((p) => Promise.resolve(p).then((value) => ({
				status: "fulfilled",
				value
			}), (reason) => ({
				status: "rejected",
				reason
			}))));
		}
		promise = allSettled(deps.map((dep) => {
			dep = assetsURL(dep, importerUrl);
			if (dep in seen) return;
			seen[dep] = true;
			const isCss = dep.endsWith(".css");
			const cssSelector = isCss ? "[rel=\"stylesheet\"]" : "";
			if (!!importerUrl) for (let i = links.length - 1; i >= 0; i--) {
				const link = links[i];
				if (link.href === dep && (!isCss || link.rel === "stylesheet")) return;
			}
			else if (document.querySelector(`link[href="${dep}"]${cssSelector}`)) return;
			const link = document.createElement("link");
			link.rel = isCss ? "stylesheet" : scriptRel;
			if (!isCss) link.as = "script";
			link.crossOrigin = "";
			link.href = dep;
			if (cspNonce) link.setAttribute("nonce", cspNonce);
			document.head.appendChild(link);
			if (isCss) return new Promise((res, rej) => {
				link.addEventListener("load", res);
				link.addEventListener("error", () => rej(/* @__PURE__ */ new Error(`Unable to preload CSS for ${dep}`)));
			});
		}));
	}
	function handlePreloadError(err) {
		const e = new Event("vite:preloadError", { cancelable: true });
		e.payload = err;
		window.dispatchEvent(e);
		if (!e.defaultPrevented) throw err;
	}
	return promise.then((res) => {
		for (const item of res || []) {
			if (item.status !== "rejected") continue;
			handlePreloadError(item.reason);
		}
		return baseModule().catch(handlePreloadError);
	});
};
//#endregion
//#region src/lib/services/emberSync.svelte.ts
var NAMESPACE$1 = "YNAB_EXT_DELTA_SYNC";
function cleanPayeeName(payee) {
	if (!payee) return "";
	if (typeof payee === "object") return payee.userImportedPayee || payee.importedPayee || payee.payeeName || payee.name || String(payee);
	if (typeof payee === "string" && payee.trim().startsWith("{") && payee.trim().endsWith("}")) try {
		const parsed = JSON.parse(payee);
		return parsed.userImportedPayee || parsed.importedPayee || parsed.payeeName || payee;
	} catch (e) {
		return payee;
	}
	return String(payee);
}
function parseMonthFromId(id) {
	if (!id) return "";
	const parts = id.split("/");
	if (parts.length < 2) return "";
	const rawMonth = parts[1];
	if (!rawMonth) return "";
	const dateParts = rawMonth.split("-");
	if (dateParts.length >= 2) return `${dateParts[0]}-${dateParts[1].padStart(2, "0")}-01`;
	return rawMonth;
}
function getTimestamp$2() {
	const d = /* @__PURE__ */ new Date();
	return d.toTimeString().split(" ")[0] + "." + String(d.getMilliseconds()).padStart(3, "0");
}
var EmberSyncManager = class {
	isInitialized = false;
	hasIngestedRealData = false;
	backfillTimeout = null;
	clearPromise = null;
	initPromise = null;
	recentMovesResolver = null;
	status = "idle";
	errorMessage = "";
	onStatusChange;
	onBatchAcknowledged;
	recentlyEditedBudgets = new SvelteMap();
	/**
	* Records a local user budget edit to prevent in-flight or delayed syncs
	* from reverting the UI during the settlement window.
	*/
	recordRecentEdit(categoryId, month, budgeted, budgetId) {
		const key = `${budgetId || this.activeBudgetId || ""}_${categoryId}_${month}`;
		this.recentlyEditedBudgets.set(key, {
			budgeted,
			timestamp: Date.now()
		});
	}
	/**
	* Returns the recently edited budgeted amount if within the 4-second TTL window.
	*/
	getRecentEdit(categoryId, month, budgetId) {
		const key = `${budgetId || this.activeBudgetId || ""}_${categoryId}_${month}`;
		const item = this.recentlyEditedBudgets.get(key);
		if (!item) return null;
		if (Date.now() - item.timestamp > 4e3) {
			this.recentlyEditedBudgets.delete(key);
			return null;
		}
		return item.budgeted;
	}
	extractBudgetIdFromUrl() {
		if (typeof window === "undefined") return "";
		try {
			const match = window.location.pathname.match(/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i);
			if (match && /^[0-9a-f-]{36}$/i.test(match[1])) return match[1].trim();
		} catch {}
		return "";
	}
	constructor() {
		if (typeof window !== "undefined") {
			this.activeBudgetId = this.extractBudgetIdFromUrl();
			this.loadSessionState(this.activeBudgetId);
		}
	}
	setStatus(newStatus, errorMsg = "") {
		this.status = newStatus;
		if (errorMsg) this.errorMessage = errorMsg;
		if (this.onStatusChange) this.onStatusChange(newStatus, this.errorMessage);
	}
	activeBudgetId = "";
	activeBudgetVersionId = "";
	activeUserId = "";
	#accounts = /* @__PURE__ */ state(proxy({}));
	get accounts() {
		return get(this.#accounts);
	}
	set accounts(value) {
		set(this.#accounts, value, true);
	}
	#accountMeta = /* @__PURE__ */ state(proxy({}));
	get accountMeta() {
		return get(this.#accountMeta);
	}
	set accountMeta(value) {
		set(this.#accountMeta, value, true);
	}
	#payees = /* @__PURE__ */ state(proxy({}));
	get payees() {
		return get(this.#payees);
	}
	set payees(value) {
		set(this.#payees, value, true);
	}
	scheduledTransactions = [];
	#isInitialBackfillComplete = /* @__PURE__ */ state(false);
	get isInitialBackfillComplete() {
		return get(this.#isInitialBackfillComplete);
	}
	set isInitialBackfillComplete(value) {
		set(this.#isInitialBackfillComplete, value, true);
	}
	saveSessionState(budgetId) {
		const bId = budgetId || this.activeBudgetId || this.extractBudgetIdFromUrl();
		if (!bId) return;
		const accountsKey = `ynab_accounts_${bId}`;
		const accountMetaKey = `ynab_account_meta_${bId}`;
		const payeesKey = `ynab_payees_${bId}`;
		const backfillKey = `ynab_initial_backfill_complete_${bId}`;
		const ingestedKey = `ynab_has_ingested_real_data_${bId}`;
		if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) chrome.storage.local.set({
			[accountsKey]: this.accounts,
			[accountMetaKey]: this.accountMeta,
			[payeesKey]: this.payees,
			[backfillKey]: this.isInitialBackfillComplete,
			[ingestedKey]: this.hasIngestedRealData,
			ynab_last_visited_budget_id: bId
		});
		if (typeof localStorage !== "undefined") try {
			localStorage.setItem(accountsKey, JSON.stringify(this.accounts));
			localStorage.setItem(accountMetaKey, JSON.stringify(this.accountMeta));
			localStorage.setItem(payeesKey, JSON.stringify(this.payees));
			localStorage.setItem(backfillKey, String(this.isInitialBackfillComplete));
			localStorage.setItem(ingestedKey, String(this.hasIngestedRealData));
			localStorage.setItem("ynab_last_visited_budget_id", bId);
		} catch (e) {
			console.warn(`[${getTimestamp$2()}] [Advanced Plan] Failed to save session state to localStorage:`, e);
		}
	}
	loadSessionState(targetBudgetId) {
		const urlBudgetId = this.extractBudgetIdFromUrl();
		const bId = targetBudgetId || urlBudgetId || this.activeBudgetId;
		if (bId && this.activeBudgetId !== bId) this.activeBudgetId = bId;
		this.initPromise = (async () => {
			const currentId = this.activeBudgetId || bId;
			const accountsKey = currentId ? `ynab_accounts_${currentId}` : "ynab_accounts";
			const accountMetaKey = currentId ? `ynab_account_meta_${currentId}` : "ynab_account_meta";
			const payeesKey = currentId ? `ynab_payees_${currentId}` : "ynab_payees";
			const backfillKey = currentId ? `ynab_initial_backfill_complete_${currentId}` : "ynab_initial_backfill_complete";
			const ingestedKey = currentId ? `ynab_has_ingested_real_data_${currentId}` : "ynab_has_ingested_real_data";
			if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
				const data = await new Promise((resolve) => {
					chrome.storage.local.get([
						accountsKey,
						accountMetaKey,
						payeesKey,
						backfillKey,
						ingestedKey,
						"ynab_accounts",
						"ynab_account_meta",
						"ynab_payees",
						"ynab_has_ingested_real_data",
						"ynab_initial_backfill_complete",
						"ynab_last_visited_budget_id"
					], resolve);
				});
				if (!this.activeBudgetId && data.ynab_last_visited_budget_id) this.activeBudgetId = data.ynab_last_visited_budget_id;
				this.accounts = data[accountsKey] || data.ynab_accounts || {};
				this.accountMeta = data[accountMetaKey] || data.ynab_account_meta || {};
				this.payees = data[payeesKey] || data.ynab_payees || {};
				this.hasIngestedRealData = !!(data[ingestedKey] ?? data.ynab_has_ingested_real_data);
				this.isInitialBackfillComplete = !!(data[backfillKey] ?? data.ynab_initial_backfill_complete);
				console.log(`[${getTimestamp$2()}] [Advanced Plan] Loaded session state for budget="${this.activeBudgetId}": hasIngestedRealData=${this.hasIngestedRealData}, accountsCount=${Object.keys(this.accounts).length}, payeesCount=${Object.keys(this.payees).length}`);
			} else if (typeof localStorage !== "undefined") {
				if (!this.activeBudgetId) this.activeBudgetId = localStorage.getItem("ynab_last_visited_budget_id") || "";
				this.hasIngestedRealData = (localStorage.getItem(ingestedKey) ?? localStorage.getItem("ynab_has_ingested_real_data")) === "true";
				this.isInitialBackfillComplete = (localStorage.getItem(backfillKey) ?? localStorage.getItem("ynab_initial_backfill_complete")) === "true";
				try {
					const rawAccounts = localStorage.getItem(accountsKey) || localStorage.getItem("ynab_accounts");
					this.accounts = rawAccounts ? JSON.parse(rawAccounts) : {};
				} catch (e) {
					this.accounts = {};
				}
				try {
					const rawMeta = localStorage.getItem(accountMetaKey) || localStorage.getItem("ynab_account_meta");
					this.accountMeta = rawMeta ? JSON.parse(rawMeta) : {};
				} catch (e) {
					this.accountMeta = {};
				}
				try {
					const rawPayees = localStorage.getItem(payeesKey) || localStorage.getItem("ynab_payees");
					this.payees = rawPayees ? JSON.parse(rawPayees) : {};
				} catch (e) {
					this.payees = {};
				}
				console.log(`[${getTimestamp$2()}] [Advanced Plan] Loaded session state for budget="${this.activeBudgetId}": hasIngestedRealData=${this.hasIngestedRealData}, accountsCount=${Object.keys(this.accounts).length}, payeesCount=${Object.keys(this.payees).length}`);
			}
		})();
		return this.initPromise;
	}
	initialize() {
		if (this.isInitialized) return;
		this.isInitialized = true;
		this.loadSessionState();
		window.addEventListener("YNAB_EXT_MESSAGE", this.handleExtensionMessage.bind(this));
		window.postMessage({
			namespace: "YNAB_EXT_DELTA_SYNC",
			type: "PING"
		}, "*");
		console.log(`[${getTimestamp$2()}] [Advanced Plan] emberSync initialized, sent PING to page_script.`);
	}
	/** Called by budgetRepository after page_script signals it is ready */
	requestBudget(budgetId) {
		this.setStatus("loading");
		this.errorMessage = "";
		window.postMessage({
			namespace: NAMESPACE$1,
			type: "FETCH_BUDGET",
			payload: { budgetId }
		}, "*");
	}
	async applyNativeWrite(payload) {
		window.postMessage({
			namespace: NAMESPACE$1,
			type: "APPLY_NATIVE_WRITE",
			payload
		}, "*");
	}
	async applyNativeBatchWrite(payload) {
		window.postMessage({
			namespace: NAMESPACE$1,
			type: "APPLY_NATIVE_BATCH_WRITE",
			payload
		}, "*");
	}
	requestUndoRedoState() {
		window.postMessage({
			namespace: NAMESPACE$1,
			type: "GET_UNDO_REDO_STATE"
		}, "*");
	}
	fetchRecentMoves() {
		return new Promise((resolve) => {
			this.recentMovesResolver = resolve;
			window.postMessage({
				namespace: NAMESPACE$1,
				type: "GET_RECENT_MOVES"
			}, "*");
		});
	}
	hasSentFetchBudget = false;
	async handleExtensionMessage(e) {
		if (this.initPromise) await this.initPromise;
		const { type, payload, error } = e.detail;
		console.log(`[${getTimestamp$2()}] [Advanced Plan] Received extension message:`, type, "payload keys:", payload ? Object.keys(payload) : null);
		if (type === "PAGE_SCRIPT_READY") {
			if (!this.hasSentFetchBudget) {
				this.hasSentFetchBudget = true;
				this.requestBudget();
			}
		} else if (type === "ACTIVATED") this.requestUndoRedoState();
		else if (type === "BUDGET_SWITCH_STARTING") {
			const { budgetId } = payload || {};
			if (budgetId && this.activeBudgetId !== budgetId) {
				console.warn(`[${getTimestamp$2()}] [Advanced Plan] BUDGET_SWITCH_STARTING detected: ${this.activeBudgetId} -> ${budgetId}. Performing partition switch...`);
				this.activeBudgetId = budgetId;
				this.hasIngestedRealData = true;
				this.isInitialBackfillComplete = false;
				this.recentlyEditedBudgets.clear();
				this.loadSessionState(budgetId);
				this.saveSessionState(budgetId);
				this.setStatus("loading");
				budgetRepository.clearInMemoryState();
				await budgetRepository.refreshAllFromDB();
				this.requestBudget(budgetId);
			}
		} else if (type === "BUDGET_DATA_RESPONSE") {
			const syncType = payload.syncType || "delta";
			await this.ingestCatalogData(payload);
			if (syncType === "bootstrap") {
				const categoriesCount = await db.categories.count();
				if (!this.hasIngestedRealData || categoriesCount === 0) {
					this.setStatus("loading");
					this.isInitialBackfillComplete = false;
					this.saveSessionState();
					if (this.backfillTimeout) clearTimeout(this.backfillTimeout);
					this.backfillTimeout = setTimeout(() => {
						if (this.status === "loading") this.setStatus("ready");
					}, 6e3);
				} else this.setStatus("ready");
			} else if (syncType === "backfill") {
				if (payload.mcbs?.length > 0 || payload.mcbcs?.length > 0 || (payload.serverKnowledge || 0) > 0) {
					if (this.backfillTimeout) clearTimeout(this.backfillTimeout);
					this.setStatus("ready");
				}
			} else this.setStatus("ready");
		} else if (type === "BUDGET_DATA_ERROR") {
			this.setStatus("error", this.friendlyError(error));
			console.error(`[${getTimestamp$2()}] [Advanced Plan] Budget data error:`, error);
		} else if (type === "GET_RECENT_MOVES_RESPONSE") {
			if (this.recentMovesResolver) {
				this.recentMovesResolver(payload);
				this.recentMovesResolver = null;
			}
		} else if (type === "UNDO_REDO_STATE") historyManager.setUndoRedoState(payload.canUndo, payload.canRedo);
		else if (type === "APPLY_NATIVE_BATCH_WRITE_SUCCESS") {
			const { batchId } = payload || {};
			if (batchId && this.onBatchAcknowledged) this.onBatchAcknowledged(batchId, true);
		} else if (type === "APPLY_NATIVE_BATCH_WRITE_ERROR") {
			const { batchId, error: batchError } = payload || {};
			if (batchId && this.onBatchAcknowledged) this.onBatchAcknowledged(batchId, false, batchError);
		}
	}
	friendlyError(errorCode) {
		if (errorCode?.includes("TIMEOUT_WAITING_FOR_YNAB")) return "YNAB is taking longer than expected to load. Please navigate to a budget month in YNAB, then click \"Try Again\".";
		if (errorCode?.includes("BUDGET_VERSION_NOT_FOUND")) return "Could not determine your active budget. Please make sure you are on the YNAB budget page and try again.";
		if (errorCode?.includes("BOOTSTRAP_FAILED")) return "Could not load budget data from YNAB. Please refresh the page and try again.";
		return "Your Advanced Plan data could not be loaded. Please refresh the page and try again.";
	}
	getTimestamp() {
		const d = /* @__PURE__ */ new Date();
		return d.toTimeString().split(" ")[0] + "." + String(d.getMilliseconds()).padStart(3, "0");
	}
	async ingestCatalogData(payload) {
		if (payload?.source === "xhr_request_intercept") {
			console.warn(`[${this.getTimestamp()}] [Advanced Plan Ingest] Ignoring outgoing XHR request intercept payload to prevent transient display revert.`);
			return;
		}
		const incomingCheckId = payload?.budgetVersionId || payload?.budgetId;
		const isSameBudget = !incomingCheckId || incomingCheckId === this.activeBudgetId;
		if (payload?.source === "ember_memory_ingest" && this.hasIngestedRealData && this.isInitialBackfillComplete && isSameBudget) {
			console.warn(`[${this.getTimestamp()}] [Advanced Plan Ingest] Ignoring post-hydration ember_memory_ingest for active budget to protect calculation stability.`);
			return;
		}
		const { masterCategories = [], subcategories = [], mcbs = [], mcbcs = [], monthlyBudgets = [], monthlyBudgetCalculations = [], transactions = [], subtransactions = [], payees = [], accounts = [], budgetVersionId = "", budgetId = "", activeUserId = "", serverKnowledge = 0, deviceKnowledge = void 0, syncType = "delta", source = "", scheduledTransactions = [], scheduledSubtransactions = [] } = payload;
		console.warn(`[${this.getTimestamp()}] [Advanced Plan Ingest] ingestCatalogData start: ` + JSON.stringify({
			syncType,
			masterCategories: masterCategories.length,
			subcategories: subcategories.length,
			mcbs: mcbs.length,
			mcbcs: mcbcs.length,
			monthlyBudgets: monthlyBudgets.length,
			monthlyBudgetCalculations: monthlyBudgetCalculations.length,
			transactions: transactions.length,
			subtransactions: subtransactions.length,
			budgetVersionId,
			budgetId,
			activeUserId,
			serverKnowledge,
			deviceKnowledge
		}));
		const incomingId = budgetVersionId || budgetId;
		const isBudgetSwitch = !!(this.activeBudgetId && incomingId && this.activeBudgetId !== incomingId);
		console.warn(`[${getTimestamp$2()}] [Advanced Plan Ingest] Switch Check: ` + JSON.stringify({
			activeBudgetId: this.activeBudgetId,
			incomingBudgetId: budgetId,
			isBudgetSwitch,
			hasIngestedRealData: this.hasIngestedRealData
		}));
		if (isBudgetSwitch) {
			console.warn(`[${getTimestamp$2()}] [Advanced Plan] Budget switch detected: ${this.activeBudgetId} -> ${incomingId}. Partitioned switch.`);
			this.activeBudgetId = incomingId;
			this.hasIngestedRealData = true;
			this.isInitialBackfillComplete = false;
			this.recentlyEditedBudgets.clear();
			this.loadSessionState(incomingId);
			this.saveSessionState(incomingId);
			budgetRepository.clearInMemoryState();
			await budgetRepository.refreshAllFromDB();
		}
		const idToStore = budgetVersionId || budgetId;
		if (idToStore) {
			this.activeBudgetId = idToStore;
			this.saveSessionState(idToStore);
		}
		if (budgetVersionId) this.activeBudgetVersionId = budgetVersionId;
		if (activeUserId) this.activeUserId = activeUserId;
		if (payload.scheduledTransactions !== void 0) this.scheduledTransactions = scheduledTransactions;
		const hasRealCatalogData = mcbs.length > 0 || mcbcs.length > 0 || masterCategories.length > 0 || serverKnowledge > 0;
		if (syncType === "backfill" && hasRealCatalogData) {
			this.isInitialBackfillComplete = true;
			this.saveSessionState(idToStore || incomingId);
		}
		if (!(masterCategories.length > 0 || subcategories.length > 0 || mcbs.length > 0 || mcbcs.length > 0 || monthlyBudgets.length > 0 || monthlyBudgetCalculations.length > 0 || transactions.length > 0 || subtransactions.length > 0 || payees.length > 0 || accounts.length > 0 || scheduledTransactions.length > 0 || scheduledSubtransactions.length > 0)) {
			console.warn(`[${getTimestamp$2()}] [Advanced Plan Ingest] Ingest catalog data called with no entities. Skipping DB transaction.`);
			this.hasIngestedRealData = true;
			this.saveSessionState(incomingId);
			return;
		}
		const hasCategoryDefinitions = masterCategories.length > 0 || subcategories.length > 0;
		if (!this.hasIngestedRealData && hasCategoryDefinitions) {
			this.hasIngestedRealData = true;
			this.saveSessionState(incomingId);
			this.clearPromise = (async () => {
				try {
					await db.transaction("rw", [
						db.category_groups,
						db.categories,
						db.monthly_budgets,
						db.monthly_metadata
					], async () => {
						await db.category_groups.where("budget_id").equals("mock-ynab-budget-id").delete();
						await db.categories.where("budget_id").equals("mock-ynab-budget-id").delete();
						await db.monthly_budgets.where("budget_id").equals("mock-ynab-budget-id").delete();
						await db.monthly_metadata.where("budget_id").equals("mock-ynab-budget-id").delete();
					});
				} catch (err) {} finally {
					this.clearPromise = null;
				}
			})();
		}
		if (this.clearPromise) await this.clearPromise;
		const isDelta = syncType === "delta";
		let hasDBChanges = false;
		const transactionTables = [];
		if (mcbs.length > 0 || mcbcs.length > 0) {
			transactionTables.push(db.monthly_budgets);
			transactionTables.push(db.sync_queue);
		}
		if (monthlyBudgets.length > 0 || monthlyBudgetCalculations.length > 0) transactionTables.push(db.monthly_metadata);
		if (masterCategories.length > 0) transactionTables.push(db.category_groups);
		if (subcategories.length > 0) transactionTables.push(db.categories);
		if (transactions.length > 0) transactionTables.push(db.transactions);
		if (subtransactions.length > 0) transactionTables.push(db.subtransactions);
		if (scheduledTransactions.length > 0) transactionTables.push(db.scheduled_transactions);
		if (scheduledSubtransactions.length > 0) transactionTables.push(db.scheduled_subtransactions);
		if (transactionTables.length === 0) {
			this.hasIngestedRealData = true;
			return;
		}
		await db.transaction("rw", transactionTables, async () => {
			const existingBudgetsMap = /* @__PURE__ */ new Map();
			const existingMetadataMap = /* @__PURE__ */ new Map();
			const existingTxsMap = /* @__PURE__ */ new Map();
			const existingSubTxsMap = /* @__PURE__ */ new Map();
			const compositeKeysToFetch = [];
			for (const mcb of mcbs) {
				const id = mcb?.id || mcb?.entity_id || mcb?.entityId;
				if (!id || mcb.is_tombstone) continue;
				const parts = id.split("/");
				if (parts.length < 3) continue;
				const month = parseMonthFromId(id);
				const catId = parts[2];
				compositeKeysToFetch.push([catId, month]);
			}
			for (const calc of mcbcs) {
				const id = calc?.id || calc?.entity_id || calc?.entityId;
				if (!id || calc.is_tombstone) continue;
				const parts = id.split("/");
				if (parts.length < 3) continue;
				const month = parseMonthFromId(id);
				const catId = parts[2];
				compositeKeysToFetch.push([catId, month]);
			}
			if (syncType === "backfill") {
				const existingBudgets = await db.monthly_budgets.where("budget_id").equals(incomingId).toArray();
				for (const eb of existingBudgets) existingBudgetsMap.set(`${eb.category_id}_${eb.month}`, eb);
			} else if (compositeKeysToFetch.length > 0) {
				const uniqueKeysMap = /* @__PURE__ */ new Map();
				for (const key of compositeKeysToFetch) uniqueKeysMap.set(`${key[0]}_${key[1]}`, key);
				const uniqueKeys = Array.from(uniqueKeysMap.values());
				const existingBudgets = (await db.monthly_budgets.bulkGet(uniqueKeys)).filter(Boolean);
				for (const eb of existingBudgets) existingBudgetsMap.set(`${eb.category_id}_${eb.month}`, eb);
			}
			const existingMetadata = await db.monthly_metadata.where("budget_id").equals(incomingId).toArray();
			for (const em of existingMetadata) existingMetadataMap.set(em.month, em);
			const incomingTxIds = transactions.map((t) => t.id).filter(Boolean);
			if (incomingTxIds.length > 0 && syncType !== "backfill") for (let i = 0; i < incomingTxIds.length; i += 500) {
				const chunk = incomingTxIds.slice(i, i + 500);
				const existingTxs = await db.transactions.where("id").anyOf(chunk).toArray();
				for (const et of existingTxs) existingTxsMap.set(et.id, et);
			}
			const incomingSubTxIds = subtransactions.map((st) => st.id).filter(Boolean);
			if (incomingSubTxIds.length > 0 && syncType !== "backfill") for (let i = 0; i < incomingSubTxIds.length; i += 500) {
				const chunk = incomingSubTxIds.slice(i, i + 500);
				const existingSubTxs = await db.subtransactions.where("id").anyOf(chunk).toArray();
				for (const est of existingSubTxs) existingSubTxsMap.set(est.id, est);
			}
			const groupsToPut = [];
			for (const group of masterCategories) {
				if (!group?.id || group.is_tombstone) continue;
				if (group.internal_name) continue;
				groupsToPut.push({
					group_id: group.id,
					budget_id: incomingId,
					name: group.name || "Unnamed Group",
					hidden: !!group.is_hidden,
					deleted: false,
					sort_order: group.sortable_index ?? null
				});
			}
			const categoriesToPut = [];
			const groupIdSet = new Set(groupsToPut.map((g) => g.group_id));
			for (const cat of subcategories) {
				if (!cat?.id || cat.is_tombstone) continue;
				if (cat.internal_name === "Category/__ImmediateIncome__") {
					localStorage.setItem(`ynab_immediate_income_category_id_${incomingId}`, cat.id);
					localStorage.setItem("ynab_immediate_income_category_id", cat.id);
				} else if (cat.internal_name === "Category/__DeferredIncome__") {
					localStorage.setItem(`ynab_deferred_income_category_id_${incomingId}`, cat.id);
					localStorage.setItem("ynab_deferred_income_category_id", cat.id);
				}
				if (!groupIdSet.has(cat.entities_master_category_id)) continue;
				categoriesToPut.push({
					category_id: cat.id,
					budget_id: incomingId,
					name: cat.name || "Unnamed Category",
					group_id: cat.entities_master_category_id,
					hidden: !!cat.is_hidden,
					deleted: false,
					goal_type: cat.goal_type || null,
					goal_target: cat.goal_target_amount != null ? cat.goal_target_amount / 1e3 : null,
					goal_creation_month: cat.goal_created_on || cat.goal_creation_month || null,
					goal_created_on: cat.goal_created_on || cat.goal_creation_month || null,
					goal_target_month: cat.goal_target_date || cat.goal_target_month || null,
					goal_day: cat.goal_day ?? null,
					goal_needs_whole_amount: !!cat.goal_needs_whole_amount,
					goal_cadence: cat.goal_cadence ?? null,
					goal_cadence_frequency: cat.goal_cadence_frequency ?? null,
					goal_snoozed_at: cat.goal_snoozed_at || cat.goalSnoozedAt || (cat.isGoalSnoozed || cat.isSnoozed ? (/* @__PURE__ */ new Date()).toISOString() : null),
					note: cat.note || null,
					sort_order: cat.sortable_index ?? null
				});
			}
			if (groupsToPut.length > 0) {
				if (isBudgetSwitch) {
					const incomingGroupIds = new Set(groupsToPut.map((g) => g.group_id));
					const orphanedGroupIds = (await db.category_groups.where("budget_id").equals(incomingId).toArray()).filter((g) => !incomingGroupIds.has(g.group_id)).map((g) => g.group_id);
					if (orphanedGroupIds.length > 0) {
						console.warn(`[Advanced Plan Ingest] Purging ${orphanedGroupIds.length} orphaned category groups from budget ${incomingId}.`);
						await db.category_groups.bulkDelete(orphanedGroupIds);
					}
				}
				await db.category_groups.bulkPut(groupsToPut);
				hasDBChanges = true;
			}
			if (categoriesToPut.length > 0) {
				if (isBudgetSwitch) {
					const incomingCatIds = new Set(categoriesToPut.map((c) => c.category_id));
					const orphanedCatIds = (await db.categories.where("budget_id").equals(incomingId).toArray()).filter((c) => !incomingCatIds.has(c.category_id)).map((c) => c.category_id);
					if (orphanedCatIds.length > 0) {
						console.warn(`[Advanced Plan Ingest] Purging ${orphanedCatIds.length} orphaned categories from budget ${incomingId}.`);
						await db.categories.bulkDelete(orphanedCatIds);
						await db.monthly_budgets.where("category_id").anyOf(orphanedCatIds).delete();
					}
				}
				await db.categories.bulkPut(categoriesToPut);
				hasDBChanges = true;
			}
			const budgetUpdatesMap = /* @__PURE__ */ new Map();
			for (const mcb of mcbs) {
				const id = mcb?.id || mcb?.entity_id || mcb?.entityId;
				if (!id || mcb.is_tombstone) continue;
				const parts = id.split("/");
				if (parts.length < 3) continue;
				const month = parseMonthFromId(id);
				const catId = parts[2];
				const key = `${catId}_${month}`;
				budgetUpdatesMap.set(key, {
					catId,
					month,
					budgeted: (mcb.budgeted || 0) / 1e3,
					goal_snoozed_at: mcb.goal_snoozed_at || mcb.goalSnoozedAt || null
				});
			}
			for (const calc of mcbcs) {
				const id = calc?.id || calc?.entity_id || calc?.entityId;
				if (!id || calc.is_tombstone) continue;
				const parts = id.split("/");
				if (parts.length < 3) continue;
				const month = parseMonthFromId(id);
				const catId = parts[2];
				const key = `${catId}_${month}`;
				const existingUpdate = budgetUpdatesMap.get(key);
				if (existingUpdate) existingUpdate.calc = calc;
				else budgetUpdatesMap.set(key, {
					catId,
					month,
					calc
				});
			}
			const pendingQueueItems = await db.sync_queue.toArray();
			const isUndoRedo = source === "undo" || source === "redo";
			if (isUndoRedo) this.recentlyEditedBudgets.clear();
			if (isUndoRedo && pendingQueueItems.length > 0) {
				const budgetItemIds = pendingQueueItems.filter((item) => item.month !== "target" && item.month !== "note" && item.month !== "month_note").map((item) => item.id).filter((id) => id !== void 0);
				if (budgetItemIds.length > 0) await db.sync_queue.bulkDelete(budgetItemIds);
			}
			const pendingQueueMap = new SvelteMap();
			const pendingSnoozeMap = new SvelteMap();
			if (!isUndoRedo) {
				for (const item of pendingQueueItems) if (item.month !== "target" && item.month !== "note" && item.month !== "month_note" && !item.month.endsWith("_snooze")) {
					const key = `${item.category_id}_${item.month}`;
					const existingPending = pendingQueueMap.get(key);
					if (!existingPending || (item.timestamp || 0) >= (existingPending.timestamp || 0)) pendingQueueMap.set(key, item);
				} else if (item.month.endsWith("_snooze")) {
					const realMonth = item.month.replace("_snooze", "");
					pendingSnoozeMap.set(`${item.category_id}_${realMonth}`, item.goal_snoozed_at ?? null);
				}
			}
			const budgetsToPut = [];
			for (const [_, update] of budgetUpdatesMap) {
				const { catId, month, budgeted, calc, goal_snoozed_at: mcbSnoozedAt } = update;
				const existing = existingBudgetsMap.get(`${catId}_${month}`);
				const pendingQueueItem = pendingQueueMap.get(`${catId}_${month}`);
				const recentEdit = !isUndoRedo ? this.getRecentEdit(catId, month) : null;
				let finalBudgeted = existing ? existing.budgeted : 0;
				if (!isUndoRedo && pendingQueueItem && pendingQueueItem.budgeted !== void 0) finalBudgeted = pendingQueueItem.budgeted;
				else if (recentEdit !== null && recentEdit !== void 0) finalBudgeted = recentEdit;
				else if (budgeted !== void 0) finalBudgeted = budgeted;
				let activity = existing ? existing.activity : 0;
				if (calc) {
					if (calc.activity !== void 0) activity = (calc.activity ?? 0) / 1e3;
					else if (calc.cash_outflows !== void 0) activity = (calc.cash_outflows ?? 0) / 1e3;
					else if (calc.cashOutflows !== void 0) activity = (calc.cashOutflows ?? 0) / 1e3;
				}
				let cash_outflows = existing ? existing.cash_outflows ?? null : null;
				if (calc) {
					if (calc.cash_outflows !== void 0) cash_outflows = calc.cash_outflows !== null ? calc.cash_outflows / 1e3 : null;
					else if (calc.cashOutflows !== void 0) cash_outflows = calc.cashOutflows !== null ? calc.cashOutflows / 1e3 : null;
				}
				let credit_outflows = existing ? existing.credit_outflows ?? null : null;
				if (calc) {
					if (calc.credit_outflows !== void 0) credit_outflows = calc.credit_outflows !== null ? calc.credit_outflows / 1e3 : null;
					else if (calc.creditOutflows !== void 0) credit_outflows = calc.creditOutflows !== null ? calc.creditOutflows / 1e3 : null;
				}
				let balance = existing ? existing.balance : 0;
				if (calc && calc.balance !== void 0) balance = (calc.balance ?? 0) / 1e3;
				let goal_under_funded = existing ? existing.goal_under_funded : null;
				if (calc && calc.goal_under_funded !== void 0) goal_under_funded = calc.goal_under_funded !== null ? calc.goal_under_funded / 1e3 : null;
				let goal_overall_left = existing ? existing.goal_overall_left : null;
				if (calc && calc.goal_overall_left !== void 0) goal_overall_left = calc.goal_overall_left !== null ? calc.goal_overall_left / 1e3 : null;
				let goal_percentage_complete = existing ? existing.goal_percentage_complete : null;
				if (calc && calc.goal_percentage_complete !== void 0) goal_percentage_complete = calc.goal_percentage_complete;
				let goal_target = existing ? existing.goal_target : null;
				if (calc && calc.goal_target !== void 0) goal_target = calc.goal_target !== null ? calc.goal_target / 1e3 : null;
				let goal_overall_funded = existing ? existing.goal_overall_funded : null;
				if (calc && calc.goal_overall_funded !== void 0) goal_overall_funded = calc.goal_overall_funded !== null ? calc.goal_overall_funded / 1e3 : null;
				let goal_snoozed_at = mcbSnoozedAt !== void 0 ? mcbSnoozedAt : calc && calc.goal_snoozed_at !== void 0 ? calc.goal_snoozed_at : calc && calc.goalSnoozedAt !== void 0 ? calc.goalSnoozedAt : existing ? existing.goal_snoozed_at : null;
				const pendingSnooze = pendingSnoozeMap.get(`${catId}_${month}`);
				if (!isUndoRedo && pendingSnooze !== void 0) goal_snoozed_at = pendingSnooze;
				if (!existing || existing.budgeted !== finalBudgeted || existing.activity !== activity || existing.balance !== balance || existing.goal_under_funded !== goal_under_funded || existing.goal_overall_left !== goal_overall_left || existing.goal_percentage_complete !== goal_percentage_complete || existing.goal_target !== goal_target || existing.goal_overall_funded !== goal_overall_funded || existing.goal_snoozed_at !== goal_snoozed_at || existing.cash_outflows !== cash_outflows || existing.credit_outflows !== credit_outflows) budgetsToPut.push({
					category_id: catId,
					budget_id: incomingId,
					month,
					budgeted: finalBudgeted,
					activity,
					balance,
					goal_under_funded,
					goal_overall_left,
					goal_percentage_complete,
					goal_target,
					goal_overall_funded,
					goal_snoozed_at,
					cash_outflows,
					credit_outflows
				});
			}
			if (budgetsToPut.length > 0) {
				for (let i = 0; i < budgetsToPut.length; i += 1e3) await db.monthly_budgets.bulkPut(budgetsToPut.slice(i, i + 1e3));
				hasDBChanges = true;
			}
			const metadataToPut = [];
			const mbcalMap = /* @__PURE__ */ new Map();
			for (const cal of monthlyBudgetCalculations) {
				const id = cal?.id || cal?.entity_id || cal?.entityId;
				if (!id || cal.is_tombstone) continue;
				const month = parseMonthFromId(id);
				if (month) mbcalMap.set(month, cal);
			}
			const mbMap = /* @__PURE__ */ new Map();
			for (const mb of monthlyBudgets) {
				if (!mb || mb.is_tombstone) continue;
				let month = "";
				const mbId = mb.id || mb.entity_id || mb.entityId;
				if (mbId) month = parseMonthFromId(mbId);
				if (!month && mb.month) month = mb.month.slice(0, 7) + "-01";
				if (month) mbMap.set(month, mb);
			}
			const allMonthsSet = new Set([...mbcalMap.keys(), ...mbMap.keys()]);
			for (const month of allMonthsSet) {
				const mb = mbMap.get(month);
				const cal = mbcalMap.get(month);
				const existing = existingMetadataMap.get(month);
				let income = existing ? existing.income : 0;
				if (mb && mb.income !== void 0) income = (mb.income ?? 0) / 1e3;
				let to_be_budgeted = existing ? existing.to_be_budgeted : 0;
				if (mb) {
					const val = mb.to_be_budgeted !== void 0 ? mb.to_be_budgeted : mb.toBeBudgeted;
					if (val !== void 0) to_be_budgeted = (val ?? 0) / 1e3;
				}
				if (cal && cal.available_to_budget !== void 0) to_be_budgeted = (cal.available_to_budget ?? 0) / 1e3;
				let immediate_income = existing ? existing.immediate_income : void 0;
				if (cal && cal.immediate_income !== void 0) immediate_income = (cal.immediate_income ?? 0) / 1e3;
				let budgeted = existing ? existing.budgeted : void 0;
				if (cal && cal.budgeted !== void 0) budgeted = (cal.budgeted ?? 0) / 1e3;
				let cash_outflows = existing ? existing.cash_outflows : void 0;
				if (cal && cal.cash_outflows !== void 0) cash_outflows = (cal.cash_outflows ?? 0) / 1e3;
				let balance = existing ? existing.balance : void 0;
				if (cal && cal.balance !== void 0) balance = (cal.balance ?? 0) / 1e3;
				let over_spent = existing ? existing.over_spent : void 0;
				if (cal && cal.over_spent !== void 0) over_spent = (cal.over_spent ?? 0) / 1e3;
				let available_to_budget = existing ? existing.available_to_budget : void 0;
				if (cal && cal.available_to_budget !== void 0) available_to_budget = (cal.available_to_budget ?? 0) / 1e3;
				let note = existing ? existing.note : null;
				if (mb && mb.note !== void 0) note = mb.note || null;
				if (!existing || existing.income !== income || existing.to_be_budgeted !== to_be_budgeted || existing.immediate_income !== immediate_income || existing.budgeted !== budgeted || existing.cash_outflows !== cash_outflows || existing.balance !== balance || existing.over_spent !== over_spent || existing.available_to_budget !== available_to_budget || existing.note !== note) metadataToPut.push({
					id: `${incomingId}_${month}`,
					budget_id: incomingId,
					month,
					income,
					to_be_budgeted,
					immediate_income,
					budgeted,
					cash_outflows,
					balance,
					over_spent,
					available_to_budget,
					note
				});
			}
			if (metadataToPut.length > 0) {
				for (let i = 0; i < metadataToPut.length; i += 1e3) await db.monthly_metadata.bulkPut(metadataToPut.slice(i, i + 1e3));
				hasDBChanges = true;
			}
			let payeesChanged = false;
			for (const p of payees) if (p && p.id) if (p.is_tombstone) {
				if (this.payees[p.id]) {
					delete this.payees[p.id];
					payeesChanged = true;
				}
			} else {
				const pName = p.name || p.payee_name || p.payeeName || "";
				if (pName && this.payees[p.id] !== pName) {
					this.payees[p.id] = pName;
					payeesChanged = true;
				}
			}
			if (payeesChanged) this.saveSessionState(incomingId);
			const payeeMap = new Map(Object.entries(this.payees));
			for (const p of payees) if (p && p.id && !p.is_tombstone) {
				const pName = p.name || p.payee_name || p.payeeName || "";
				if (pName) payeeMap.set(p.id, pName);
			}
			let accountsChanged = false;
			for (const a of accounts) if (a && a.id) if (a.is_tombstone) {
				if (this.accounts[a.id]) {
					delete this.accounts[a.id];
					delete this.accountMeta[a.id];
					accountsChanged = true;
				}
			} else {
				const nameVal = a.account_name || a.accountName || a.name || "Unnamed Account";
				const onBudgetVal = a.on_budget !== void 0 ? !!a.on_budget : a.onBudget !== void 0 ? !!a.onBudget : true;
				const closedVal = a.closed !== void 0 ? !!a.closed : a.is_closed !== void 0 ? !!a.is_closed : false;
				const typeVal = a.type || a.account_type || "";
				const existingMeta = this.accountMeta[a.id];
				const metaChanged = !existingMeta || existingMeta.onBudget !== onBudgetVal || existingMeta.closed !== closedVal || existingMeta.type !== typeVal;
				if (this.accounts[a.id] !== nameVal || metaChanged) {
					this.accounts[a.id] = nameVal;
					this.accountMeta[a.id] = {
						onBudget: onBudgetVal,
						closed: closedVal,
						type: typeVal
					};
					accountsChanged = true;
				}
			}
			if (accountsChanged) this.saveSessionState(incomingId);
			const accountMap = new Map(Object.entries(this.accounts));
			const txsToPut = [];
			const txsToDelete = [];
			for (const t of transactions) {
				if (!t?.id) continue;
				const isPending = t.source === "Pending";
				if (t.is_tombstone || isPending) {
					txsToDelete.push(t.id);
					continue;
				}
				const existing = existingTxsMap.get(t.id) || null;
				let category_id = t.entities_subcategory_id;
				if (category_id === void 0 && existing) category_id = existing.category_id;
				let date = t.date;
				if (date === void 0 && existing) date = existing.date;
				let amount = t.amount !== void 0 ? t.amount / 1e3 : existing ? existing.amount : 0;
				let payee_id = t.entities_payee_id !== void 0 ? t.entities_payee_id : existing ? existing.payee_id : null;
				let payeeName = "";
				if (payee_id) payeeName = payeeMap.get(payee_id) || this.payees[payee_id] || "";
				if (!payeeName) payeeName = t.imported_payee || "";
				if (!payeeName && t.transfer_account_id) {
					const accName = accountMap.get(t.transfer_account_id);
					payeeName = accName ? `Transfer: ${accName}` : "Transfer";
				}
				if (!payeeName && existing && existing.payee && existing.payee !== "Transaction") payeeName = existing.payee;
				if (!payeeName) payeeName = "Transaction";
				payeeName = cleanPayeeName(payeeName);
				let memo = t.memo !== void 0 ? t.memo : existing ? existing.memo : "";
				let transfer_account_id = t.transfer_account_id !== void 0 ? t.transfer_account_id : existing ? existing.transfer_account_id : null;
				let account_id = t.entities_account_id !== void 0 ? t.entities_account_id : existing ? existing.account_id : null;
				let matched_transaction_id = t.matched_transaction_id !== void 0 ? t.matched_transaction_id : existing ? existing.matched_transaction_id : null;
				let source = t.source !== void 0 ? t.source : existing ? existing.source : null;
				let ynab_id = t.ynab_id !== void 0 ? t.ynab_id : existing ? existing.ynab_id : null;
				txsToPut.push({
					id: t.id,
					budget_id: incomingId,
					category_id,
					date,
					amount,
					payee: payeeName,
					payee_id,
					memo,
					transfer_account_id,
					deleted: false,
					account_id,
					is_pending: isPending,
					matched_transaction_id,
					source,
					ynab_id
				});
			}
			if (txsToDelete.length > 0) {
				await Promise.all(txsToDelete.map((id) => db.transactions.delete(id)));
				hasDBChanges = true;
			}
			let skipTxWrites = false;
			if (syncType === "backfill" && transactions.length > 0) {
				if (await db.transactions.where("budget_id").equals(incomingId).count() === transactions.length) skipTxWrites = true;
			}
			if (txsToPut.length > 0 && !skipTxWrites) {
				for (let i = 0; i < txsToPut.length; i += 1e3) await db.transactions.bulkPut(txsToPut.slice(i, i + 1e3));
				hasDBChanges = true;
			}
			const subTxsToPut = [];
			const subTxsToDelete = [];
			for (const st of subtransactions) {
				if (!st?.id) continue;
				if (st.is_tombstone || st.deleted || st.is_deleted) {
					subTxsToDelete.push(st.id);
					continue;
				}
				const existing = existingSubTxsMap.get(st.id) || null;
				const txId = st.entities_transaction_id !== void 0 ? st.entities_transaction_id : st.transaction_id !== void 0 ? st.transaction_id : existing ? existing.transaction_id : "";
				const catId = st.entities_subcategory_id !== void 0 ? st.entities_subcategory_id : st.category_id !== void 0 ? st.category_id : existing ? existing.category_id : null;
				subTxsToPut.push({
					id: st.id,
					budget_id: incomingId,
					transaction_id: txId,
					category_id: catId,
					amount: st.amount !== void 0 ? st.amount / 1e3 : existing ? existing.amount : 0,
					memo: st.memo !== void 0 ? st.memo : existing ? existing.memo : "",
					deleted: false
				});
			}
			if (subTxsToDelete.length > 0) {
				await Promise.all(subTxsToDelete.map((id) => db.subtransactions.delete(id)));
				hasDBChanges = true;
			}
			let skipSubTxWrites = false;
			if (syncType === "backfill" && subtransactions.length > 0) {
				if (await db.subtransactions.where("budget_id").equals(incomingId).count() === subtransactions.length) skipSubTxWrites = true;
			}
			if (subTxsToPut.length > 0 && !skipSubTxWrites) {
				await db.subtransactions.bulkPut(subTxsToPut);
				hasDBChanges = true;
			}
			const mappedSchedTxs = [];
			const schedTxMap = /* @__PURE__ */ new Map();
			for (const t of scheduledTransactions) {
				if (!t || t.is_tombstone || t.deleted || t.is_deleted) continue;
				const categoryId = t.entities_subcategory_id;
				let parsedUpcoming = [];
				if (Array.isArray(t.upcoming_instances)) parsedUpcoming = t.upcoming_instances;
				else if (typeof t.upcoming_instances === "string") {
					const cleaned = t.upcoming_instances.replace(/^{|}$/g, "");
					parsedUpcoming = cleaned ? cleaned.split(",").map((s) => s.trim()) : [];
				}
				const date = parsedUpcoming.length > 0 ? parsedUpcoming[0] : t.date;
				const amount = (t.amount || 0) / 1e3;
				let payeeName = "";
				if (t.entities_payee_id) payeeName = payeeMap.get(t.entities_payee_id) || this.payees[t.entities_payee_id] || "";
				if (!payeeName && t.transfer_account_id) {
					const accName = accountMap.get(t.transfer_account_id);
					payeeName = accName ? `Transfer: ${accName}` : "Transfer";
				}
				if (!payeeName) payeeName = "Scheduled Transaction";
				const item = {
					id: t.id,
					budget_id: incomingId,
					category_id: categoryId,
					date,
					amount,
					payee: payeeName,
					memo: t.memo || "",
					deleted: false,
					account_id: t.entities_account_id || null,
					frequency: t.frequency || null,
					upcoming_instances: parsedUpcoming
				};
				mappedSchedTxs.push(item);
				schedTxMap.set(t.id, item);
			}
			const schedTxsToDelete = [];
			const schedTxsToPut = [];
			const incomingSchedTxIds = /* @__PURE__ */ new Set();
			for (const t of scheduledTransactions) {
				if (!t?.id) continue;
				if (t.is_tombstone || t.deleted || t.is_deleted) {
					schedTxsToDelete.push(t.id);
					continue;
				}
				const mapped = schedTxMap.get(t.id);
				if (mapped) {
					schedTxsToPut.push(mapped);
					incomingSchedTxIds.add(t.id);
				}
			}
			if (!isDelta && scheduledTransactions.length > 0) {
				const dbKeys = await db.scheduled_transactions.where("budget_id").equals(incomingId).primaryKeys();
				for (const id of dbKeys) if (!incomingSchedTxIds.has(id) && !schedTxsToDelete.includes(id)) schedTxsToDelete.push(id);
			}
			if (schedTxsToDelete.length > 0) {
				await Promise.all(schedTxsToDelete.map((id) => db.scheduled_transactions.delete(id)));
				hasDBChanges = true;
			}
			if (schedTxsToPut.length > 0) {
				await db.scheduled_transactions.bulkPut(schedTxsToPut);
				hasDBChanges = true;
			}
			const mappedSchedSubTxs = [];
			for (const st of scheduledSubtransactions) {
				if (!st || st.is_tombstone || st.deleted || st.is_deleted) continue;
				const categoryId = st.entities_subcategory_id;
				const parentId = st.entities_scheduled_transaction_id || st.entities_transaction_id || st.scheduled_transaction_id;
				const parent = schedTxMap.get(parentId);
				if (!parent) continue;
				mappedSchedSubTxs.push({
					id: st.id,
					budget_id: incomingId,
					transaction_id: parentId,
					category_id: categoryId,
					amount: (st.amount || 0) / 1e3,
					memo: st.memo || "",
					deleted: false,
					date: parent.date
				});
			}
			const schedSubTxsToDelete = [];
			const schedSubTxsToPut = [];
			const incomingSchedSubTxIds = /* @__PURE__ */ new Set();
			for (const st of scheduledSubtransactions) {
				if (!st?.id) continue;
				if (st.is_tombstone || st.deleted || st.is_deleted) {
					schedSubTxsToDelete.push(st.id);
					continue;
				}
				const mapped = mappedSchedSubTxs.find((s) => s.id === st.id);
				if (mapped) {
					schedSubTxsToPut.push(mapped);
					incomingSchedSubTxIds.add(st.id);
				}
			}
			if (!isDelta && scheduledSubtransactions.length > 0) {
				const dbSubKeys = await db.scheduled_subtransactions.where("budget_id").equals(incomingId).primaryKeys();
				for (const id of dbSubKeys) if (!incomingSchedSubTxIds.has(id) && !schedSubTxsToDelete.includes(id)) schedSubTxsToDelete.push(id);
			}
			if (schedSubTxsToDelete.length > 0) {
				await Promise.all(schedSubTxsToDelete.map((id) => db.scheduled_subtransactions.delete(id)));
				hasDBChanges = true;
			}
			if (schedSubTxsToPut.length > 0) {
				await db.scheduled_subtransactions.bulkPut(schedSubTxsToPut);
				hasDBChanges = true;
			}
		});
		if (hasDBChanges) {
			console.warn(`[${this.getTimestamp()}] [Advanced Plan Ingest] DB transaction complete for syncType=${syncType}. Dispatching ynab-db-mutated to Svelte.`);
			if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("ynab-db-mutated"));
			console.warn(`[${this.getTimestamp()}] [Advanced Plan Ingest] Scheduling debounced budgetRepository.scheduleRefresh(60).`);
			budgetRepository.scheduleRefresh(60);
		} else console.warn(`[${this.getTimestamp()}] [Advanced Plan Ingest] DB transaction complete for syncType=${syncType}. No changes detected. Skipping event dispatch.`);
		if (isBudgetSwitch) __vitePreload(async () => {
			const { syncManager } = await Promise.resolve().then(() => syncQueue_svelte_exports);
			return { syncManager };
		}, void 0).then(({ syncManager }) => {
			syncManager.updateQueueLength();
		}).catch((err) => {
			console.warn(`[${getTimestamp$2()}] [Advanced Plan] Failed to refresh queue length:`, err);
		});
		this.hasIngestedRealData = true;
		this.saveSessionState(incomingId);
		masterCategories.filter((g) => !g.is_tombstone && !g.internal_name).length;
		subcategories.filter((c) => !c.is_tombstone).length;
		mcbs.filter((m) => !m.is_tombstone).length;
	}
};
var emberSync = new EmberSyncManager();
//#endregion
//#region src/lib/services/settingsService.svelte.ts
var SettingsService = class {
	#rtaDisplay = /* @__PURE__ */ state("both");
	get rtaDisplay() {
		return get(this.#rtaDisplay);
	}
	set rtaDisplay(value) {
		set(this.#rtaDisplay, value, true);
	}
	#enableScheduledInActivity = /* @__PURE__ */ state(false);
	get enableScheduledInActivity() {
		return get(this.#enableScheduledInActivity);
	}
	set enableScheduledInActivity(value) {
		set(this.#enableScheduledInActivity, value, true);
	}
	#scheduledProjectionMonths = /* @__PURE__ */ state(3);
	get scheduledProjectionMonths() {
		return get(this.#scheduledProjectionMonths);
	}
	set scheduledProjectionMonths(value) {
		set(this.#scheduledProjectionMonths, value, true);
	}
	#isLoaded = /* @__PURE__ */ state(false);
	get isLoaded() {
		return get(this.#isLoaded);
	}
	set isLoaded(value) {
		set(this.#isLoaded, value, true);
	}
	constructor() {
		if (browser) {
			this.load();
			this.listen();
		}
	}
	async load() {
		if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.sync) try {
			const result = await chrome.storage.sync.get({
				rtaDisplay: "both",
				enableScheduledInActivity: false,
				scheduledProjectionMonths: 3
			});
			this.rtaDisplay = result.rtaDisplay;
			this.enableScheduledInActivity = !!result.enableScheduledInActivity;
			this.scheduledProjectionMonths = Number(result.scheduledProjectionMonths ?? 3);
		} catch (e) {
			console.error("[SettingsService] Failed to load settings from chrome.storage.sync:", e);
			this.loadFallback();
		}
		else this.loadFallback();
		this.isLoaded = true;
	}
	loadFallback() {
		const rta = localStorage.getItem("ynab_settings_rta_display");
		if (rta) this.rtaDisplay = rta;
		const sched = localStorage.getItem("ynab_settings_scheduled_activity");
		if (sched) this.enableScheduledInActivity = sched === "true";
		const proj = localStorage.getItem("ynab_settings_scheduled_projection_months");
		if (proj) this.scheduledProjectionMonths = Number(proj);
	}
	listen() {
		if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) chrome.storage.onChanged.addListener((changes, areaName) => {
			if (areaName === "sync") {
				if (changes.rtaDisplay) this.rtaDisplay = changes.rtaDisplay.newValue;
				if (changes.enableScheduledInActivity) this.enableScheduledInActivity = changes.enableScheduledInActivity.newValue;
				if (changes.scheduledProjectionMonths) this.scheduledProjectionMonths = Number(changes.scheduledProjectionMonths.newValue);
			}
		});
	}
	async saveSetting(key, value) {
		if (key === "rtaDisplay") this.rtaDisplay = value;
		else if (key === "enableScheduledInActivity") this.enableScheduledInActivity = value;
		else if (key === "scheduledProjectionMonths") this.scheduledProjectionMonths = Number(value);
		if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.sync) try {
			await chrome.storage.sync.set({ [key]: value });
		} catch (e) {
			console.error(`[SettingsService] Failed to save setting ${key} to chrome.storage.sync:`, e);
			this.saveFallback(key, value);
		}
		else this.saveFallback(key, value);
	}
	saveFallback(key, value) {
		if (key === "rtaDisplay") localStorage.setItem("ynab_settings_rta_display", value);
		else if (key === "enableScheduledInActivity") localStorage.setItem("ynab_settings_scheduled_activity", String(value));
		else if (key === "scheduledProjectionMonths") localStorage.setItem("ynab_settings_scheduled_projection_months", String(value));
	}
};
var settingsService = new SettingsService();
//#endregion
//#region src/lib/services/budgetRepository.svelte.ts
function setEmberSyncMode(enabled) {
	budgetRepository.isEmberSyncMode = enabled;
	if (enabled && browser) {
		window.isEmberSyncMode = true;
		emberSync.initialize();
	}
}
function getTimestamp$1() {
	const d = /* @__PURE__ */ new Date();
	return d.toTimeString().split(" ")[0] + "." + String(d.getMilliseconds()).padStart(3, "0");
}
function adjustMonthStr(monthStr, delta) {
	if (!monthStr) return "";
	const [yStr, mStr, dStr] = monthStr.split("-");
	let y = parseInt(yStr);
	let m = parseInt(mStr);
	m += delta;
	while (m < 1) {
		m += 12;
		y--;
	}
	while (m > 12) {
		m -= 12;
		y++;
	}
	return dStr !== void 0 ? `${y}-${String(m).padStart(2, "0")}-01` : `${y}-${String(m).padStart(2, "0")}`;
}
function generateContinuousMonths(startStr, endStr) {
	const monthsList = [];
	const [startYStr, startMStr] = startStr.split("-");
	const [endYStr, endMStr] = endStr.split("-");
	let currY = parseInt(startYStr);
	let currM = parseInt(startMStr);
	const endY = parseInt(endYStr);
	const endM = parseInt(endMStr);
	const hasDay = startStr.split("-").length >= 3;
	while (currY < endY || currY === endY && currM <= endM) {
		const monthPart = String(currM).padStart(2, "0");
		const monthStr = hasDay ? `${currY}-${monthPart}-01` : `${currY}-${monthPart}`;
		monthsList.push(monthStr);
		currM++;
		if (currM > 12) {
			currM = 1;
			currY++;
		}
	}
	return monthsList;
}
function getNextOccurrence(dateStr, frequency, startDateStr) {
	if (!dateStr || !frequency) return "";
	const date = /* @__PURE__ */ new Date(dateStr + "T00:00:00");
	switch (frequency) {
		case "Daily":
			date.setDate(date.getDate() + 1);
			break;
		case "Weekly":
			date.setDate(date.getDate() + 7);
			break;
		case "EveryOtherWeek":
			date.setDate(date.getDate() + 14);
			break;
		case "TwiceAMonth": {
			const startDay = startDateStr ? parseInt(startDateStr.split("-")[2]) : date.getDate();
			const baseAnchor = startDay > 15 ? startDay - 15 : startDay;
			if (date.getDate() <= baseAnchor) {
				const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
				date.setDate(Math.min(baseAnchor + 15, lastDay));
			} else {
				date.setMonth(date.getMonth() + 1);
				date.setDate(baseAnchor);
			}
			break;
		}
		case "EveryFourWeeks":
			date.setDate(date.getDate() + 28);
			break;
		case "Monthly":
			date.setMonth(date.getMonth() + 1);
			break;
		case "EveryOtherMonth":
			date.setMonth(date.getMonth() + 2);
			break;
		case "EveryThreeMonths":
			date.setMonth(date.getMonth() + 3);
			break;
		case "EveryFourMonths":
			date.setMonth(date.getMonth() + 4);
			break;
		case "SemiAnnually":
			date.setMonth(date.getMonth() + 6);
			break;
		case "Yearly":
			date.setFullYear(date.getFullYear() + 1);
			break;
		case "EveryOtherYear":
			date.setFullYear(date.getFullYear() + 2);
			break;
		default: return "";
	}
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
var BudgetRepository = class {
	#isEmberSyncMode = /* @__PURE__ */ state(proxy(typeof window !== "undefined" && (window.location.hostname.includes("ynab.com") || window.isEmberSyncMode)));
	get isEmberSyncMode() {
		return get(this.#isEmberSyncMode);
	}
	set isEmberSyncMode(value) {
		set(this.#isEmberSyncMode, value, true);
	}
	#_categories = /* @__PURE__ */ state(proxy([]));
	get _categories() {
		return get(this.#_categories);
	}
	set _categories(value) {
		set(this.#_categories, value, true);
	}
	#_groups = /* @__PURE__ */ state(proxy([]));
	get _groups() {
		return get(this.#_groups);
	}
	set _groups(value) {
		set(this.#_groups, value, true);
	}
	#_monthlyBudgets = /* @__PURE__ */ state(proxy([]));
	get _monthlyBudgets() {
		return get(this.#_monthlyBudgets);
	}
	set _monthlyBudgets(value) {
		set(this.#_monthlyBudgets, value, true);
	}
	#_monthlyMetadataList = /* @__PURE__ */ state(proxy([]));
	get _monthlyMetadataList() {
		return get(this.#_monthlyMetadataList);
	}
	set _monthlyMetadataList(value) {
		set(this.#_monthlyMetadataList, value, true);
	}
	#_syncQueue = /* @__PURE__ */ state(proxy([]));
	get _syncQueue() {
		return get(this.#_syncQueue);
	}
	set _syncQueue(value) {
		set(this.#_syncQueue, value, true);
	}
	#_allMonths = /* @__PURE__ */ state(proxy([]));
	get _allMonths() {
		return get(this.#_allMonths);
	}
	set _allMonths(value) {
		set(this.#_allMonths, value, true);
	}
	#_monthlyBudgetedTotals = /* @__PURE__ */ state(proxy({}));
	get _monthlyBudgetedTotals() {
		return get(this.#_monthlyBudgetedTotals);
	}
	set _monthlyBudgetedTotals(value) {
		set(this.#_monthlyBudgetedTotals, value, true);
	}
	#_monthlyOverspendingTotals = /* @__PURE__ */ state(proxy({}));
	get _monthlyOverspendingTotals() {
		return get(this.#_monthlyOverspendingTotals);
	}
	set _monthlyOverspendingTotals(value) {
		set(this.#_monthlyOverspendingTotals, value, true);
	}
	#_scheduledTransactions = /* @__PURE__ */ state(proxy([]));
	get _scheduledTransactions() {
		return get(this.#_scheduledTransactions);
	}
	set _scheduledTransactions(value) {
		set(this.#_scheduledTransactions, value, true);
	}
	#_uncategorizedTransactions = /* @__PURE__ */ state(proxy([]));
	get _uncategorizedTransactions() {
		return get(this.#_uncategorizedTransactions);
	}
	set _uncategorizedTransactions(value) {
		set(this.#_uncategorizedTransactions, value, true);
	}
	#_loading = /* @__PURE__ */ state(true);
	get _loading() {
		return get(this.#_loading);
	}
	set _loading(value) {
		set(this.#_loading, value, true);
	}
	#_dbVersion = /* @__PURE__ */ state(0);
	get _dbVersion() {
		return get(this.#_dbVersion);
	}
	set _dbVersion(value) {
		set(this.#_dbVersion, value, true);
	}
	#_activityHasTransactions = /* @__PURE__ */ state(proxy(/* @__PURE__ */ new Set()));
	get _activityHasTransactions() {
		return get(this.#_activityHasTransactions);
	}
	set _activityHasTransactions(value) {
		set(this.#_activityHasTransactions, value, true);
	}
	_hasHydratedHistoryForBudget = null;
	clearInMemoryState() {
		if (this._refreshTimeout) {
			clearTimeout(this._refreshTimeout);
			this._refreshTimeout = null;
		}
		if (this._hydrationTimer) {
			clearTimeout(this._hydrationTimer);
			this._hydrationTimer = null;
		}
		this._isHydratingHistory = false;
		this._hasHydratedHistoryForBudget = null;
		this._pendingRefreshAgain = false;
		this._categories = [];
		this._groups = [];
		this._monthlyBudgets = [];
		this._monthlyBudgetedTotals = {};
		this._monthlyOverspendingTotals = {};
		this._monthlyMetadataList = [];
		this._scheduledTransactions = [];
		this._uncategorizedTransactions = [];
		this._activityHasTransactions = /* @__PURE__ */ new Set();
		this._loading = true;
	}
	_subs = [];
	_refreshTimeout = null;
	_hydrationTimer = null;
	_isRefreshing = false;
	_pendingRefreshAgain = false;
	constructor() {
		console.warn(`[${getTimestamp$1()}] [Advanced Plan] BudgetRepository constructor entered!`);
		if (browser) {
			window.db = db;
			this.initialize();
			window.addEventListener("ynab-db-mutated", () => {
				const d = /* @__PURE__ */ new Date();
				const time = d.toTimeString().split(" ")[0] + "." + String(d.getMilliseconds()).padStart(3, "0");
				console.warn(`[${time}] [Advanced Plan] ynab-db-mutated event received in Svelte budgetRepository!`);
				this._dbVersion++;
				this.scheduleRefresh(60);
			});
		}
	}
	scheduleRefresh(delayMs = 60) {
		if (this._refreshTimeout) clearTimeout(this._refreshTimeout);
		this._refreshTimeout = setTimeout(() => {
			this._refreshTimeout = null;
			this.refreshAllFromDB();
		}, delayMs);
	}
	async initialize() {
		if (emberSync.initPromise) await emberSync.initPromise;
		this.refreshAllFromDB();
	}
	/**
	* Manually re-query all IndexedDB tables and update reactive state.
	* Called when we receive a 'ynab-db-mutated' event or directly after
	* ingestCatalogData commits its Dexie transaction.
	*/
	async refreshAllFromDB() {
		if (this._refreshTimeout) {
			clearTimeout(this._refreshTimeout);
			this._refreshTimeout = null;
		}
		if (this._isRefreshing) {
			this._pendingRefreshAgain = true;
			return;
		}
		this._isRefreshing = true;
		try {
			const today = /* @__PURE__ */ new Date();
			const currentMonthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-01`;
			const activeCutoff = adjustMonthStr(currentMonthStr, -24);
			const activeBudgetId = emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl() || "";
			if (!activeBudgetId) {
				console.warn(`[${getTimestamp$1()}] [Advanced Plan DB Refresh] No activeBudgetId available; skipping query.`);
				return;
			}
			const [rawCats, rawGroups, rawBudgets, rawMetadata, rawQueue, schedTxs, schedSubtxs, activeWindowTxs, uncatSubtxs] = await Promise.all([
				db.categories.where("budget_id").equals(activeBudgetId).toArray(),
				db.category_groups.where("budget_id").equals(activeBudgetId).toArray(),
				db.monthly_budgets.where("[budget_id+month]").between([activeBudgetId, activeCutoff], [activeBudgetId, "9999-12-31"]).toArray(),
				db.monthly_metadata.where("budget_id").equals(activeBudgetId).toArray(),
				db.sync_queue.filter((item) => !item.budget_id || item.budget_id === activeBudgetId).toArray(),
				db.scheduled_transactions.where("budget_id").equals(activeBudgetId).toArray(),
				db.scheduled_subtransactions.where("budget_id").equals(activeBudgetId).toArray(),
				db.transactions.where("[budget_id+date]").between([activeBudgetId, activeCutoff], [activeBudgetId, "9999-12-31"]).toArray(),
				db.subtransactions.where("budget_id").equals(activeBudgetId).filter((st) => !st.deleted && !st.category_id).toArray()
			]);
			let cats = rawCats;
			let groups = rawGroups;
			let allBudgets = rawBudgets;
			let metadataList = rawMetadata;
			let queue = rawQueue;
			cats.sort((a, b) => {
				const sa = a.sort_order ?? 0;
				const sb = b.sort_order ?? 0;
				if (sa !== sb) return sa - sb;
				return a.name.localeCompare(b.name);
			});
			groups.sort((a, b) => {
				const sa = a.sort_order ?? 0;
				const sb = b.sort_order ?? 0;
				if (sa !== sb) return sa - sb;
				return a.name.localeCompare(b.name);
			});
			const d = /* @__PURE__ */ new Date();
			const time = d.toTimeString().split(" ")[0] + "." + String(d.getMilliseconds()).padStart(3, "0");
			console.warn(`[${time}] [Advanced Plan DB Refresh] Loaded ${allBudgets.length} active budgets (gte ${activeCutoff}).`);
			const budgetedTotals = {};
			const overspendingTotals = {};
			for (const b of allBudgets) {
				budgetedTotals[b.month] = (budgetedTotals[b.month] || 0) + b.budgeted;
				if (b.balance < 0) overspendingTotals[b.month] = (overspendingTotals[b.month] || 0) + Math.abs(b.balance);
			}
			const hasTxsKeys = /* @__PURE__ */ new Set();
			const uncatCandidates = [];
			for (const t of activeWindowTxs) {
				if (t.deleted || t.is_pending) continue;
				if (!t.category_id && !t.transfer_account_id) uncatCandidates.push(t);
				if (t.category_id && t.date) {
					const month = t.date.slice(0, 7) + "-01";
					hasTxsKeys.add(`${t.category_id}_${month}`);
				}
			}
			let computedUncategorizedTransactions = [];
			if (uncatCandidates.length > 0 || uncatSubtxs.length > 0) {
				const parentIds = [...new Set(uncatSubtxs.map((st) => st.transaction_id))];
				const matchedIds = uncatCandidates.map((t) => t.matched_transaction_id).filter((id) => Boolean(id));
				const idsToFetch = [...new Set([...parentIds, ...matchedIds])];
				const fetchedTxsRaw = idsToFetch.length > 0 ? await db.transactions.bulkGet(idsToFetch) : [];
				const txsMap = new Map(fetchedTxsRaw.filter(Boolean).map((t) => [t.id, t]));
				const splitParentIds = new Set(parentIds);
				const validUncatTxs = uncatCandidates.filter((t) => {
					if (splitParentIds.has(t.id) || t.id.includes("_") && splitParentIds.has(t.id.split("_")[0])) return false;
					const meta = t.account_id ? emberSync.accountMeta[t.account_id] : null;
					if (meta && !meta.onBudget) return false;
					if (t.matched_transaction_id) {
						const matched = txsMap.get(t.matched_transaction_id);
						if (matched && (matched.category_id || matched.transfer_account_id)) return false;
					}
					return true;
				});
				const validUncatSubtxs = uncatSubtxs.map((st) => {
					const parent = txsMap.get(st.transaction_id);
					return {
						id: st.id,
						date: parent ? parent.date : "",
						amount: st.amount,
						payee: parent ? parent.payee || "Split Transaction" : "Split Transaction",
						memo: st.memo || (parent ? parent.memo : "") || "",
						parentDeleted: parent ? parent.deleted : true,
						parentPending: parent ? parent.is_pending : false,
						accountId: parent ? parent.account_id : null
					};
				}).filter((st) => {
					if (st.date === "" || st.parentDeleted || st.parentPending) return false;
					const meta = st.accountId ? emberSync.accountMeta[st.accountId] : null;
					if (meta && !meta.onBudget) return false;
					return true;
				});
				computedUncategorizedTransactions = [...validUncatTxs.map((t) => ({
					id: t.id,
					date: t.date,
					amount: t.amount,
					payee: t.payee || "Transaction",
					memo: t.memo || ""
				})), ...validUncatSubtxs];
				for (const u of computedUncategorizedTransactions) {
					if (!u.date) continue;
					const month = u.date.slice(0, 7) + "-01";
					if (u.amount < 0) overspendingTotals[month] = (overspendingTotals[month] || 0) + Math.abs(u.amount);
				}
			}
			const uniqueMonthSet = /* @__PURE__ */ new Set();
			for (let i = 0; i < metadataList.length; i++) uniqueMonthSet.add(metadataList[i].month);
			for (let i = 0; i < allBudgets.length; i++) uniqueMonthSet.add(allBudgets[i].month);
			const keys = Array.from(uniqueMonthSet).sort();
			let computedAllMonths = [];
			if (keys.length === 0) computedAllMonths = generateContinuousMonths(adjustMonthStr(currentMonthStr, -12), adjustMonthStr(currentMonthStr, 12));
			else {
				const startMonth = keys[0];
				computedAllMonths = generateContinuousMonths(startMonth, adjustMonthStr(keys[keys.length - 1] > currentMonthStr ? keys[keys.length - 1] : currentMonthStr, 6));
			}
			const schedParentMap = new Map(schedTxs.map((p) => [p.id, p]));
			const projMonths = settingsService.scheduledProjectionMonths;
			let horizonMonthStr = "";
			if (projMonths === 0) horizonMonthStr = computedAllMonths.length > 0 ? computedAllMonths[computedAllMonths.length - 1] : "";
			else {
				const todayDate = /* @__PURE__ */ new Date();
				todayDate.setMonth(todayDate.getMonth() + projMonths - 1);
				const y = todayDate.getFullYear();
				const m = String(todayDate.getMonth() + 1).padStart(2, "0");
				const lastDay = new Date(y, todayDate.getMonth() + 1, 0).getDate();
				horizonMonthStr = `${y}-${m}-${String(lastDay).padStart(2, "0")}`;
			}
			if (!horizonMonthStr) {
				const fallbackDate = /* @__PURE__ */ new Date();
				fallbackDate.setMonth(fallbackDate.getMonth() + 2);
				const y = fallbackDate.getFullYear();
				const m = String(fallbackDate.getMonth() + 1).padStart(2, "0");
				const lastDay = new Date(y, fallbackDate.getMonth() + 1, 0).getDate();
				horizonMonthStr = `${y}-${m}-${String(lastDay).padStart(2, "0")}`;
			}
			const mappedSchedTxs = [];
			for (const t of schedTxs) {
				if (t.deleted || t.is_deleted || t.is_tombstone) continue;
				let curDate = t.date;
				if (!curDate) continue;
				let safetyCounter = 0;
				while (curDate && curDate <= horizonMonthStr && safetyCounter < 100) {
					mappedSchedTxs.push({
						...t,
						date: curDate
					});
					if (!t.frequency || t.frequency === "Once" || t.frequency === "Never") break;
					const next = getNextOccurrence(curDate, t.frequency, t.date);
					if (!next || next === curDate) break;
					curDate = next;
					safetyCounter++;
				}
			}
			const mappedSchedSubTxs = [];
			const orphanedSchedSubtxIds = [];
			for (const st of schedSubtxs) {
				if (st.deleted || st.is_deleted || st.is_tombstone) {
					orphanedSchedSubtxIds.push(st.id);
					continue;
				}
				const parent = schedParentMap.get(st.transaction_id);
				if (!parent || parent.deleted || parent.is_deleted || parent.is_tombstone) {
					orphanedSchedSubtxIds.push(st.id);
					continue;
				}
				let curDate = parent.date;
				if (!curDate) continue;
				let safetyCounter = 0;
				while (curDate && curDate <= horizonMonthStr && safetyCounter < 100) {
					mappedSchedSubTxs.push({
						id: st.id,
						transaction_id: st.transaction_id,
						category_id: st.category_id,
						date: curDate,
						amount: st.amount,
						payee: parent.payee,
						memo: st.memo || parent.memo || "",
						account_id: parent.account_id,
						isSubtransaction: true
					});
					if (!parent.frequency || parent.frequency === "Once" || parent.frequency === "Never") break;
					const next = getNextOccurrence(curDate, parent.frequency, parent.date);
					if (!next || next === curDate) break;
					curDate = next;
					safetyCounter++;
				}
			}
			if (orphanedSchedSubtxIds.length > 0) db.scheduled_subtransactions.bulkDelete(orphanedSchedSubtxIds).catch((err) => {
				console.warn(`[${getTimestamp$1()}] [Advanced Plan] Failed to prune orphaned scheduled subtransactions:`, err);
			});
			const computedScheduledTransactions = [...mappedSchedTxs, ...mappedSchedSubTxs];
			const existingHistorical = this._monthlyBudgets.filter((b) => b.month < activeCutoff);
			const combinedBudgets = existingHistorical.length > 0 ? [...existingHistorical, ...allBudgets] : allBudgets;
			this._categories = cats;
			this._groups = groups;
			this._monthlyBudgets = combinedBudgets;
			this._monthlyBudgetedTotals = budgetedTotals;
			this._monthlyOverspendingTotals = overspendingTotals;
			this._allMonths = computedAllMonths;
			this._monthlyMetadataList = metadataList;
			this._syncQueue = queue;
			this._scheduledTransactions = computedScheduledTransactions;
			this._uncategorizedTransactions = computedUncategorizedTransactions;
			this._activityHasTransactions = hasTxsKeys;
			this._loading = false;
			if (this._hasHydratedHistoryForBudget !== activeBudgetId) {
				if (this._hydrationTimer) clearTimeout(this._hydrationTimer);
				this._hydrationTimer = setTimeout(() => {
					this.hydrateHistoricalBudgetsInBackground(activeCutoff);
				}, 2e3);
			}
		} catch (err) {
			console.error(`[${getTimestamp$1()}] [Advanced Plan] refreshAllFromDB error:`, err);
		} finally {
			this._isRefreshing = false;
			if (this._pendingRefreshAgain) {
				this._pendingRefreshAgain = false;
				this.scheduleRefresh(30);
			}
		}
	}
	get categories() {
		return this._categories;
	}
	get groups() {
		return this._groups;
	}
	get monthlyBudgets() {
		return this._monthlyBudgets;
	}
	get monthlyMetadataList() {
		return this._monthlyMetadataList;
	}
	get syncQueue() {
		return this._syncQueue;
	}
	get allMonths() {
		return this._allMonths;
	}
	get monthlyBudgetedTotals() {
		return this._monthlyBudgetedTotals;
	}
	get monthlyOverspendingTotals() {
		return this._monthlyOverspendingTotals;
	}
	get scheduledTransactions() {
		return this._scheduledTransactions;
	}
	get uncategorizedTransactions() {
		return this._uncategorizedTransactions;
	}
	get isLoading() {
		return this._loading;
	}
	get dbVersion() {
		return this._dbVersion;
	}
	get activityHasTransactions() {
		return this._activityHasTransactions;
	}
	optimisticUpdate(categoryId, month, newBudgeted) {
		const targetBudgetIdx = this._monthlyBudgets.findIndex((b) => b.category_id === categoryId && b.month === month);
		const diff = newBudgeted - (targetBudgetIdx !== -1 ? this._monthlyBudgets[targetBudgetIdx].budgeted : 0);
		if (Math.abs(diff) < .001) return;
		if (targetBudgetIdx !== -1) {
			const target = this._monthlyBudgets[targetBudgetIdx];
			target.budgeted = newBudgeted;
			if (target.goal_under_funded !== void 0 && target.goal_under_funded !== null) {
				const monthlyRequirement = target.goal_target !== void 0 && target.goal_target !== null && target.goal_target > 0 ? target.goal_target : null;
				if (monthlyRequirement !== null) target.goal_under_funded = Math.max(0, parseFloat((monthlyRequirement - newBudgeted).toFixed(2)));
				else if (diff > 0) target.goal_under_funded = Math.max(0, parseFloat((target.goal_under_funded - diff).toFixed(2)));
			}
		} else this._monthlyBudgets.push({
			category_id: categoryId,
			month,
			budgeted: newBudgeted,
			activity: 0,
			balance: 0,
			goal_under_funded: 0
		});
		const editMonthIdx = this._allMonths.indexOf(month);
		if (editMonthIdx !== -1) for (let i = editMonthIdx; i < this._allMonths.length; i++) {
			const m = this._allMonths[i];
			const b = this._monthlyBudgets.find((x) => x.category_id === categoryId && x.month === m);
			if (b) b.balance += diff;
		}
		const metaIdx = this._monthlyMetadataList.findIndex((x) => x.month === month);
		if (metaIdx !== -1) {
			const meta = this._monthlyMetadataList[metaIdx];
			meta.budgeted = (meta.budgeted || 0) + diff;
			meta.to_be_budgeted = (meta.to_be_budgeted || 0) - diff;
			if (meta.available_to_budget !== void 0) meta.available_to_budget = (meta.available_to_budget || 0) - diff;
		}
		if (this._monthlyBudgetedTotals[month] !== void 0) this._monthlyBudgetedTotals[month] += diff;
		else this._monthlyBudgetedTotals[month] = diff;
		this._monthlyBudgets = [...this._monthlyBudgets];
		this._monthlyMetadataList = [...this._monthlyMetadataList];
		this._monthlyBudgetedTotals = { ...this._monthlyBudgetedTotals };
	}
	optimisticSnoozeUpdate(categoryId, month, isSnoozed) {
		const targetBudgetIdx = this._monthlyBudgets.findIndex((b) => b.category_id === categoryId && b.month === month);
		const snoozeVal = isSnoozed ? (/* @__PURE__ */ new Date()).toISOString() : null;
		if (targetBudgetIdx !== -1) this._monthlyBudgets[targetBudgetIdx].goal_snoozed_at = snoozeVal;
		else this._monthlyBudgets.push({
			category_id: categoryId,
			month,
			budgeted: 0,
			activity: 0,
			balance: 0,
			goal_snoozed_at: snoozeVal
		});
		this._monthlyBudgets = [...this._monthlyBudgets];
	}
	optimisticRenameCategory(categoryId, newName) {
		const catIdx = this._categories.findIndex((c) => c.category_id === categoryId);
		if (catIdx !== -1) {
			this._categories[catIdx] = {
				...this._categories[catIdx],
				name: newName
			};
			this._categories = [...this._categories];
		}
	}
	optimisticHideCategory(categoryId) {
		const catIdx = this._categories.findIndex((c) => c.category_id === categoryId);
		if (catIdx !== -1) {
			this._categories[catIdx] = {
				...this._categories[catIdx],
				hidden: true
			};
			this._categories = [...this._categories];
		}
	}
	optimisticUnhideCategory(categoryId) {
		const catIdx = this._categories.findIndex((c) => c.category_id === categoryId);
		if (catIdx !== -1) {
			this._categories[catIdx] = {
				...this._categories[catIdx],
				hidden: false
			};
			this._categories = [...this._categories];
		}
	}
	optimisticRenameCategoryGroup(groupId, newName) {
		const gIdx = this._groups.findIndex((g) => g.group_id === groupId);
		if (gIdx !== -1) {
			this._groups[gIdx] = {
				...this._groups[gIdx],
				name: newName
			};
			this._groups = [...this._groups];
		}
	}
	optimisticHideCategoryGroup(groupId) {
		const gIdx = this._groups.findIndex((g) => g.group_id === groupId);
		if (gIdx !== -1) {
			this._groups[gIdx] = {
				...this._groups[gIdx],
				hidden: true
			};
			this._groups = [...this._groups];
		}
	}
	optimisticAddCategory(category) {
		if (!this._categories.some((c) => c.category_id === category.category_id)) this._categories = [...this._categories, category];
	}
	optimisticUnhideCategoryGroup(groupId) {
		const gIdx = this._groups.findIndex((g) => g.group_id === groupId);
		if (gIdx !== -1) {
			this._groups[gIdx] = {
				...this._groups[gIdx],
				hidden: false
			};
			this._groups = [...this._groups];
		}
	}
	optimisticDeleteCategory(categoryId) {
		const catIdx = this._categories.findIndex((c) => c.category_id === categoryId);
		if (catIdx !== -1) {
			this._categories[catIdx] = {
				...this._categories[catIdx],
				deleted: true
			};
			this._categories = [...this._categories];
		}
	}
	optimisticDeleteCategoryGroup(groupId) {
		const gIdx = this._groups.findIndex((g) => g.group_id === groupId);
		if (gIdx !== -1) {
			this._groups[gIdx] = {
				...this._groups[gIdx],
				deleted: true
			};
			this._groups = [...this._groups];
		}
		let catChanged = false;
		for (let i = 0; i < this._categories.length; i++) if (this._categories[i].group_id === groupId && !this._categories[i].deleted) {
			this._categories[i] = {
				...this._categories[i],
				deleted: true
			};
			catChanged = true;
		}
		if (catChanged) this._categories = [...this._categories];
	}
	async getCategoryCount() {
		return db.categories.count();
	}
	_isHydratingHistory = false;
	async hydrateHistoricalBudgetsInBackground(cutoffMonth) {
		if (this._isHydratingHistory) return;
		this._isHydratingHistory = true;
		try {
			const activeBudgetId = emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl() || "";
			if (!activeBudgetId) {
				this._isHydratingHistory = false;
				return;
			}
			const historicalBudgets = await db.monthly_budgets.where("[budget_id+month]").between([activeBudgetId, ""], [activeBudgetId, cutoffMonth], true, false).toArray();
			this._hasHydratedHistoryForBudget = activeBudgetId;
			if (historicalBudgets.length === 0) {
				this._isHydratingHistory = false;
				return;
			}
			const existingKeySet = new Set(this._monthlyBudgets.map((b) => `${b.category_id}_${b.month}`));
			const missingHistorical = historicalBudgets.filter((b) => !existingKeySet.has(`${b.category_id}_${b.month}`));
			if (missingHistorical.length > 0) {
				const newBudgetedTotals = { ...this._monthlyBudgetedTotals };
				const newOverspendingTotals = { ...this._monthlyOverspendingTotals };
				for (const b of missingHistorical) {
					newBudgetedTotals[b.month] = (newBudgetedTotals[b.month] || 0) + b.budgeted;
					if (b.balance < 0) newOverspendingTotals[b.month] = (newOverspendingTotals[b.month] || 0) + Math.abs(b.balance);
				}
				this._monthlyBudgets = [...this._monthlyBudgets, ...missingHistorical];
				this._monthlyBudgetedTotals = newBudgetedTotals;
				this._monthlyOverspendingTotals = newOverspendingTotals;
				const d = /* @__PURE__ */ new Date();
				const time = d.toTimeString().split(" ")[0] + "." + String(d.getMilliseconds()).padStart(3, "0");
				console.warn(`[${time}] [Advanced Plan DB Refresh] Background hydration complete: +${missingHistorical.length} historical budgets merged.`);
			}
		} catch (err) {
			console.error(`[${getTimestamp$1()}] [Advanced Plan] hydrateHistoricalBudgetsInBackground error:`, err);
		} finally {
			this._isHydratingHistory = false;
		}
	}
	/**
	* On-demand fallback: ensures a specific month's budget data is in memory
	* if the user navigates directly to a historical month before background hydration finishes.
	*/
	async ensureMonthLoaded(month) {
		if (this._monthlyBudgets.some((b) => b.month === month)) return;
		const activeBudgetId = emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl() || "";
		if (!activeBudgetId) return;
		try {
			const monthBudgets = await db.monthly_budgets.where("[budget_id+month]").equals([activeBudgetId, month]).toArray();
			if (monthBudgets.length > 0) {
				const existingKeySet = new Set(this._monthlyBudgets.map((b) => `${b.category_id}_${b.month}`));
				const missing = monthBudgets.filter((b) => !existingKeySet.has(`${b.category_id}_${b.month}`));
				if (missing.length > 0) this._monthlyBudgets = [...this._monthlyBudgets, ...missing];
			}
		} catch (err) {
			console.error(`[${getTimestamp$1()}] [Advanced Plan] ensureMonthLoaded(${month}) error:`, err);
		}
	}
	destroy() {
		this._subs.forEach((s) => s.unsubscribe());
		this._subs = [];
	}
};
var budgetRepository = new BudgetRepository();
//#endregion
//#region src/lib/services/ynabSync.ts
/**
* Ingests a YNAB GET /plans/{plan_id} payload into IndexedDB (Dexie).
* Flattens the hierarchical groups and months arrays.
*/
async function ingestYnabBudget(payload) {
	const planData = payload?.data?.plan || payload?.data?.budget;
	if (!payload || !payload.data || !planData) throw new Error("Invalid YNAB plan details payload");
	const { id: budgetId, category_groups, months } = planData;
	const categoryGroups = category_groups || [];
	const apiMonths = months || [];
	await db.transaction("rw", [
		db.category_groups,
		db.categories,
		db.monthly_budgets,
		db.monthly_metadata
	], async () => {
		const groupsToPut = [];
		const categoriesToPut = [];
		let groupIdx = 0;
		for (const group of categoryGroups) {
			if (!group || !group.id) continue;
			const groupName = group.name || "";
			if (groupName.startsWith("Internal")) continue;
			groupsToPut.push({
				group_id: group.id,
				name: groupName || "Unnamed Group",
				hidden: !!group.hidden,
				deleted: !!group.deleted,
				sort_order: groupIdx++
			});
		}
		const flatCategories = planData.categories;
		let catIdx = 0;
		if (flatCategories && Array.isArray(flatCategories) && flatCategories.length > 0) for (const category of flatCategories) {
			if (!category || !category.id) continue;
			if (!groupsToPut.some((g) => g.group_id === category.category_group_id)) continue;
			categoriesToPut.push({
				category_id: category.id,
				name: category.name || "Unnamed Category",
				group_id: category.category_group_id,
				hidden: !!category.hidden,
				deleted: !!category.deleted,
				goal_type: category.goal_type || null,
				goal_target: category.goal_target ? category.goal_target / 1e3 : null,
				goal_creation_month: category.goal_creation_month || null,
				goal_target_month: category.goal_target_month || category.goal_target_date || null,
				goal_needs_whole_amount: category.goal_needs_whole_amount || false,
				goal_cadence: category.goal_cadence !== void 0 ? category.goal_cadence : null,
				goal_cadence_frequency: category.goal_cadence_frequency !== void 0 ? category.goal_cadence_frequency : null,
				goal_snoozed_at: category.goal_snoozed_at || null,
				note: category.note || null,
				sort_order: catIdx++
			});
		}
		else for (const group of categoryGroups) {
			if (!group || !group.id) continue;
			if (!groupsToPut.some((g) => g.group_id === group.id)) continue;
			if (group.categories && Array.isArray(group.categories)) for (const category of group.categories) {
				if (!category || !category.id) continue;
				categoriesToPut.push({
					category_id: category.id,
					name: category.name || "Unnamed Category",
					group_id: group.id,
					hidden: !!category.hidden,
					deleted: !!category.deleted,
					goal_type: category.goal_type || null,
					goal_target: category.goal_target ? category.goal_target / 1e3 : null,
					goal_creation_month: category.goal_creation_month || null,
					goal_target_month: category.goal_target_month || category.goal_target_date || null,
					goal_needs_whole_amount: category.goal_needs_whole_amount || false,
					goal_cadence: category.goal_cadence !== void 0 ? category.goal_cadence : null,
					goal_cadence_frequency: category.goal_cadence_frequency !== void 0 ? category.goal_cadence_frequency : null,
					goal_snoozed_at: category.goal_snoozed_at || null,
					note: category.note || null,
					sort_order: catIdx++
				});
			}
		}
		await db.category_groups.bulkPut(groupsToPut);
		await db.categories.bulkPut(categoriesToPut);
		const budgetsToPut = [];
		for (const month of apiMonths) {
			if (!month || !month.month) continue;
			const monthDateStr = month.month;
			if (month.categories && Array.isArray(month.categories)) for (const mCat of month.categories) {
				if (!mCat || !mCat.id) continue;
				const budgeted = (mCat.budgeted || 0) / 1e3;
				const activity = (mCat.activity || 0) / 1e3;
				const balance = (mCat.balance || 0) / 1e3;
				budgetsToPut.push({
					category_id: mCat.id,
					month: monthDateStr,
					budgeted,
					activity,
					balance,
					goal_snoozed_at: mCat.goal_snoozed_at || null
				});
			}
		}
		await db.monthly_budgets.bulkPut(budgetsToPut);
		const metadataToPut = [];
		for (const month of apiMonths) {
			if (!month || !month.month) continue;
			metadataToPut.push({
				month: month.month,
				income: (month.income || 0) / 1e3,
				to_be_budgeted: (month.to_be_budgeted || 0) / 1e3
			});
		}
		await db.monthly_metadata.bulkPut(metadataToPut);
	});
}
/**
* Programmatically generates a highly realistic, mathematically consistent YNAB JSON structure.
* Balance tracking: Month N Balance = Month (N-1) Balance + Budgeted + Activity
*/
function generateMockYnabResponse() {
	const months = [];
	const startYear = 2011;
	for (let y = 0; y < 20; y++) {
		const year = startYear + y;
		for (let m = 1; m <= 12; m++) {
			const monthStr = `${year}-${String(m).padStart(2, "0")}-01`;
			months.push(monthStr);
		}
	}
	const categoryGroups = [
		{
			id: "g1",
			name: "Immediate Obligations",
			hidden: false,
			deleted: false,
			categories: [
				{
					id: "c1",
					name: "Rent/Mortgage",
					baseBudget: 1400,
					baseActivity: -1400,
					goal_type: "NEED",
					goal_target: 1400,
					goal_creation_month: "2026-01-01"
				},
				{
					id: "c2",
					name: "Electric Bill",
					baseBudget: 120,
					baseActivity: -110,
					goal_type: "MF",
					goal_target: 120,
					goal_creation_month: "2026-01-01"
				},
				{
					id: "c3",
					name: "Water & Gas",
					baseBudget: 75,
					baseActivity: -68,
					goal_type: "MF",
					goal_target: 75,
					goal_creation_month: "2026-01-01"
				},
				{
					id: "c4",
					name: "Internet & Phone",
					baseBudget: 95,
					baseActivity: -95,
					goal_type: "NEED",
					goal_target: 95,
					goal_creation_month: "2026-01-01",
					goal_needs_whole_amount: true
				}
			]
		},
		{
			id: "g2",
			name: "True Expenses",
			hidden: false,
			deleted: false,
			categories: [
				{
					id: "c5",
					name: "Groceries",
					baseBudget: 500,
					baseActivity: -460,
					goal_type: "NEED",
					goal_target: 500,
					goal_creation_month: "2026-01-01"
				},
				{
					id: "c6",
					name: "Auto Insurance",
					baseBudget: 110,
					baseActivity: 0,
					goal_type: "TB",
					goal_target: 660,
					goal_creation_month: "2026-01-01"
				},
				{
					id: "c7",
					name: "Medical/Health",
					baseBudget: 60,
					baseActivity: -20,
					goal_type: "MF",
					goal_target: 60,
					goal_creation_month: "2026-01-01"
				}
			]
		},
		{
			id: "g3",
			name: "Quality of Life",
			hidden: false,
			deleted: false,
			categories: [
				{
					id: "c8",
					name: "Dining Out",
					baseBudget: 180,
					baseActivity: -195,
					goal_type: "NEED",
					goal_target: 180,
					goal_creation_month: "2026-01-01"
				},
				{
					id: "c9",
					name: "Coffee Shops",
					baseBudget: 45,
					baseActivity: -42,
					goal_type: "NEED",
					goal_target: 45,
					goal_creation_month: "2026-01-01",
					goal_snoozed_at: "2026-06-22T00:00:00Z"
				},
				{
					id: "c10",
					name: "Gym Membership",
					baseBudget: 55,
					baseActivity: -55,
					goal_type: "NEED",
					goal_target: 55,
					goal_creation_month: "2026-01-01"
				}
			]
		},
		{
			id: "g4",
			name: "Savings & Goals",
			hidden: false,
			deleted: false,
			categories: [{
				id: "c11",
				name: "Emergency Fund",
				baseBudget: 250,
				baseActivity: 0,
				goal_type: "TB",
				goal_target: 5e3,
				goal_creation_month: "2026-01-01"
			}, {
				id: "c12",
				name: "Vacation 2026",
				baseBudget: 150,
				baseActivity: 0,
				goal_type: "TBD",
				goal_target: 1800,
				goal_creation_month: "2026-01-01",
				goal_target_month: "2026-12-01"
			}]
		}
	];
	const categoryBalances = {};
	const apiMonths = months.map((mStr, mIdx) => {
		const monthCategories = [];
		let totalBudgetedMilliunits = 0;
		let totalActivityMilliunits = 0;
		for (const group of categoryGroups) for (const cat of group.categories) {
			const prevBalance = Math.max(0, categoryBalances[cat.id] || 0);
			let budgeted = cat.baseBudget;
			let activity = cat.baseActivity;
			const monthOfYear = mIdx % 12;
			if (monthOfYear === 2) {
				if (cat.id === "c2") {
					budgeted = 140;
					activity = -135;
				}
				if (cat.id === "c5") activity = -510;
			} else if (monthOfYear === 4) {
				if (cat.id === "c12") budgeted = 300;
				if (cat.id === "c8") activity = -220;
			} else if (monthOfYear === 11) {
				if (cat.id === "c6") activity = -660;
			}
			if (cat.id === "c9" && mStr.startsWith("2026-06")) {
				budgeted = 0;
				activity = 0;
			}
			const balance = prevBalance + budgeted + activity;
			categoryBalances[cat.id] = balance;
			totalBudgetedMilliunits += budgeted * 1e3;
			totalActivityMilliunits += activity * 1e3;
			monthCategories.push({
				id: cat.id,
				category_group_id: group.id,
				name: cat.name,
				budgeted: budgeted * 1e3,
				activity: activity * 1e3,
				balance: balance * 1e3,
				goal_snoozed_at: cat.id === "c9" && mStr.startsWith("2026-06") ? "2026-06-05T04:10:58.339Z" : null
			});
		}
		return {
			month: mStr,
			income: 4e3 * 1e3,
			budgeted: totalBudgetedMilliunits,
			activity: totalActivityMilliunits,
			to_be_budgeted: 450 * 1e3,
			categories: monthCategories
		};
	});
	return { data: {
		budget: {
			id: "mock-ynab-budget-id",
			name: "Personal Budget (Mock)",
			category_groups: categoryGroups.map((group) => {
				return {
					id: group.id,
					name: group.name,
					hidden: group.hidden,
					deleted: group.deleted,
					categories: group.categories.map((cat) => {
						const anyCat = cat;
						const finalBalance = categoryBalances[anyCat.id] || 0;
						return {
							id: anyCat.id,
							category_group_id: group.id,
							name: anyCat.name,
							hidden: false,
							deleted: false,
							budgeted: anyCat.baseBudget * 1e3,
							activity: anyCat.baseActivity * 1e3,
							balance: finalBalance * 1e3,
							goal_type: anyCat.goal_type || null,
							goal_target: anyCat.goal_target ? anyCat.goal_target * 1e3 : null,
							goal_creation_month: anyCat.goal_creation_month || null,
							goal_target_month: anyCat.goal_target_month || null,
							goal_needs_whole_amount: anyCat.goal_needs_whole_amount || false
						};
					})
				};
			}),
			months: apiMonths
		},
		server_knowledge: 0
	} };
}
//#endregion
//#region src/lib/services/syncQueue.svelte.ts
var syncQueue_svelte_exports = /* @__PURE__ */ __exportAll({ syncManager: () => syncManager });
function generateUUID() {
	return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
		const r = Math.random() * 16 | 0;
		return (c === "x" ? r : r & 3 | 8).toString(16);
	});
}
/**
* SyncManager coordinates offline-first operations.
* Written using Svelte 5 Runes for reactive global state management.
*/
var SyncManager = class {
	#_isOnline = /* @__PURE__ */ state(true);
	get _isOnline() {
		return get(this.#_isOnline);
	}
	set _isOnline(value) {
		set(this.#_isOnline, value, true);
	}
	#_status = /* @__PURE__ */ state("idle");
	get _status() {
		return get(this.#_status);
	}
	set _status(value) {
		set(this.#_status, value, true);
	}
	#_queueLength = /* @__PURE__ */ state(0);
	get _queueLength() {
		return get(this.#_queueLength);
	}
	set _queueLength(value) {
		set(this.#_queueLength, value, true);
	}
	#_throttleSeconds = /* @__PURE__ */ state(3);
	get _throttleSeconds() {
		return get(this.#_throttleSeconds);
	}
	set _throttleSeconds(value) {
		set(this.#_throttleSeconds, value, true);
	}
	#_processingId = /* @__PURE__ */ state(void 0);
	get _processingId() {
		return get(this.#_processingId);
	}
	set _processingId(value) {
		set(this.#_processingId, value, true);
	}
	#_logs = /* @__PURE__ */ state(proxy([]));
	get _logs() {
		return get(this.#_logs);
	}
	set _logs(value) {
		set(this.#_logs, value, true);
	}
	_isWorkerRunning = false;
	#_isInitialSyncComplete = /* @__PURE__ */ state(false);
	get _isInitialSyncComplete() {
		return get(this.#_isInitialSyncComplete);
	}
	set _isInitialSyncComplete(value) {
		set(this.#_isInitialSyncComplete, value, true);
	}
	_lastRequestTimestamp = 0;
	_lastDeltaSyncTimestamp = 0;
	inFlightBatchResolvers = new SvelteMap();
	acknowledgeBatch(batchId, success, error) {
		const resolver = this.inFlightBatchResolvers.get(batchId);
		if (resolver) {
			resolver({
				success,
				error
			});
			this.inFlightBatchResolvers.delete(batchId);
		}
	}
	constructor() {
		if (browser) {
			emberSync.onBatchAcknowledged = (batchId, success, error) => {
				this.acknowledgeBatch(batchId, success, error);
			};
			db.sync_queue.hook("creating", (_primKey, obj) => {
				if (!obj.budget_id && emberSync.activeBudgetId) obj.budget_id = emberSync.activeBudgetId;
			});
			this.resetInterruptedSyncs().then(() => this.updateQueueLength()).then(() => {
				if (this._queueLength > 0 && this._isOnline) {
					this.addLog(`Found ${this._queueLength} pending items in queue on startup. Resuming sync...`, "info");
					this.startSyncWorker();
				}
				this._isInitialSyncComplete = true;
			});
			this.addLog("Dashboard Sync Manager initialized. Offline-first active.", "success");
		}
	}
	get isInitialSyncComplete() {
		return this._isInitialSyncComplete;
	}
	get isOnline() {
		return this._isOnline;
	}
	set isOnline(value) {
		this._isOnline = value;
		if (value) {
			this.addLog("Connection state changed: ONLINE. Resuming background synchronization.", "info");
			this._status = "idle";
			this.startSyncWorker();
		} else {
			this.addLog("Connection state changed: OFFLINE. Local edits will queue.", "warn");
			this._status = "offline";
		}
	}
	get status() {
		return this._status;
	}
	get queueLength() {
		return this._queueLength;
	}
	get throttleSeconds() {
		return this._throttleSeconds;
	}
	set throttleSeconds(value) {
		this._throttleSeconds = value;
		this.addLog(`Sync throttle rate set to ${value} seconds.`, "info");
	}
	get processingId() {
		return this._processingId;
	}
	get logs() {
		return this._logs;
	}
	/**
	* Adds a log entry to the rolling activity console.
	*/
	addLog(msg, type = "info") {
		const d = /* @__PURE__ */ new Date();
		const time = d.toTimeString().split(" ")[0] + "." + String(d.getMilliseconds()).padStart(3, "0");
		this._logs = [{
			id: Math.random(),
			time,
			msg,
			type
		}, ...this._logs.slice(0, 49)];
		console.log(`[${time}] [Advanced Plan SyncQueue] [${type}] ${msg}`);
	}
	/**
	* Clears the sync console logs.
	*/
	clearLogs() {
		this._logs = [];
	}
	/**
	* Instantly updates the local IndexedDB database, propagates the balance changes
	* forward through future months, and queues the change in the sync queue.
	*/
	async updateBudget(categoryId, month, newBudgeted, categoryName) {
		const parsedBudgeted = isNaN(newBudgeted) ? 0 : newBudgeted;
		this.addLog(`Local write: Updating "${categoryName}" for ${month} to $${parsedBudgeted.toFixed(2)}`, "info");
		budgetRepository.optimisticUpdate(categoryId, month, parsedBudgeted);
		const currentBudgetId = emberSync.activeBudgetId;
		emberSync.recordRecentEdit(categoryId, month, parsedBudgeted, currentBudgetId);
		await db.transaction("rw", [db.monthly_budgets, db.sync_queue], async () => {
			const compositeKey = [categoryId, month];
			let target = await db.monthly_budgets.get(compositeKey);
			const movementAmount = parsedBudgeted - (target?.budgeted ?? 0);
			if (!target) target = {
				category_id: categoryId,
				month,
				budgeted: 0,
				activity: 0,
				balance: 0,
				budget_id: currentBudgetId
			};
			else if (!target.budget_id && currentBudgetId) target.budget_id = currentBudgetId;
			target.budgeted = parsedBudgeted;
			target.balance = (target.balance ?? 0) + movementAmount;
			if (target.goal_under_funded !== void 0 && target.goal_under_funded !== null) {
				const monthlyRequirement = target.goal_target !== void 0 && target.goal_target !== null && target.goal_target > 0 ? target.goal_target : null;
				if (monthlyRequirement !== null) target.goal_under_funded = Math.max(0, parseFloat((monthlyRequirement - parsedBudgeted).toFixed(2)));
				else if (movementAmount > 0) target.goal_under_funded = Math.max(0, parseFloat((target.goal_under_funded - movementAmount).toFixed(2)));
			}
			await db.monthly_budgets.put(target);
			const existingItem = await db.sync_queue.where("[category_id+month]").equals([categoryId, month]).first();
			if (existingItem) if (existingItem.status === "pending" || existingItem.status === "failed") {
				const prevVal = existingItem.budgeted ?? 0;
				existingItem.movement_amount = (existingItem.movement_amount ?? 0) + movementAmount;
				existingItem.budgeted = parsedBudgeted;
				if (!existingItem.budget_id && currentBudgetId) existingItem.budget_id = currentBudgetId;
				existingItem.timestamp = Date.now();
				existingItem.status = "pending";
				await db.sync_queue.put(existingItem);
				this.addLog(`Collapsed mutation in queue for ${categoryName} (${month}): $${prevVal.toFixed(2)} → $${parsedBudgeted.toFixed(2)}`, "info");
			} else {
				await db.sync_queue.add({
					category_id: categoryId,
					month,
					budgeted: parsedBudgeted,
					movement_amount: movementAmount,
					status: "pending",
					timestamp: Date.now(),
					budget_id: currentBudgetId
				});
				this.addLog(`Queued mutation for "${categoryName}" (${month}): $${parsedBudgeted.toFixed(2)} (Cell was active in sync)`, "info");
			}
			else {
				await db.sync_queue.add({
					category_id: categoryId,
					month,
					budgeted: parsedBudgeted,
					movement_amount: movementAmount,
					status: "pending",
					timestamp: Date.now(),
					budget_id: currentBudgetId
				});
				this.addLog(`Queued mutation for "${categoryName}" (${month}): $${parsedBudgeted.toFixed(2)}`, "info");
			}
		});
		await this.updateQueueLength();
		if (this._isOnline) this.startSyncWorker();
	}
	async bulkUpdateBudgets(updates) {
		if (updates.length === 0) return;
		this.addLog(`Local write: Performing bulk update of ${updates.length} category budgets`, "info");
		const currentBudgetId = emberSync.activeBudgetId;
		for (const u of updates) {
			const parsedBudgeted = isNaN(u.newBudgeted) ? 0 : u.newBudgeted;
			budgetRepository.optimisticUpdate(u.categoryId, u.month, parsedBudgeted);
			emberSync.recordRecentEdit(u.categoryId, u.month, parsedBudgeted, currentBudgetId);
		}
		await db.transaction("rw", [db.monthly_budgets, db.sync_queue], async () => {
			for (const u of updates) {
				const parsedBudgeted = isNaN(u.newBudgeted) ? 0 : u.newBudgeted;
				const compositeKey = [u.categoryId, u.month];
				let target = await db.monthly_budgets.get(compositeKey);
				const movementAmount = parsedBudgeted - (target?.budgeted ?? 0);
				if (!target) target = {
					category_id: u.categoryId,
					month: u.month,
					budgeted: 0,
					activity: 0,
					balance: 0,
					budget_id: currentBudgetId
				};
				else if (!target.budget_id && currentBudgetId) target.budget_id = currentBudgetId;
				target.budgeted = parsedBudgeted;
				target.balance = (target.balance ?? 0) + movementAmount;
				if (target.goal_under_funded !== void 0 && target.goal_under_funded !== null) target.goal_under_funded = Math.max(0, parseFloat((target.goal_under_funded - movementAmount).toFixed(2)));
				await db.monthly_budgets.put(target);
				const existingItem = await db.sync_queue.where("[category_id+month]").equals([u.categoryId, u.month]).first();
				if (existingItem) if (existingItem.status === "pending" || existingItem.status === "failed") {
					existingItem.movement_amount = (existingItem.movement_amount ?? 0) + movementAmount;
					existingItem.budgeted = parsedBudgeted;
					if (!existingItem.budget_id && currentBudgetId) existingItem.budget_id = currentBudgetId;
					existingItem.timestamp = Date.now();
					existingItem.status = "pending";
					await db.sync_queue.put(existingItem);
				} else await db.sync_queue.add({
					category_id: u.categoryId,
					month: u.month,
					budgeted: parsedBudgeted,
					movement_amount: movementAmount,
					status: "pending",
					timestamp: Date.now(),
					budget_id: currentBudgetId
				});
				else await db.sync_queue.add({
					category_id: u.categoryId,
					month: u.month,
					budgeted: parsedBudgeted,
					movement_amount: movementAmount,
					status: "pending",
					timestamp: Date.now(),
					budget_id: currentBudgetId
				});
			}
		});
		await this.updateQueueLength();
		if (this._isOnline) this.startSyncWorker();
	}
	/**
	* Instantly queues a target config mutation in the sync queue.
	* Collapses/overwrites existing pending target configurations for the category.
	*/
	async updateTarget(categoryId, goalType, goalTarget, goalTargetMonth = null, goalNeedsWholeAmount = null, goalCadence = null, goalCadenceFrequency = null, goalDay = null, categoryName, goalCreatedOn) {
		this.addLog(`Local write: Queueing target update for "${categoryName || categoryId}" to YNAB`, "info");
		await db.transaction("rw", [db.sync_queue, db.categories], async () => {
			const category = await db.categories.get(categoryId);
			if (category) {
				category.goal_type = goalType;
				category.goal_target = goalTarget;
				category.goal_target_month = goalTargetMonth;
				category.goal_needs_whole_amount = goalNeedsWholeAmount;
				category.goal_cadence = goalCadence;
				category.goal_cadence_frequency = goalCadenceFrequency;
				category.goal_day = goalDay;
				if (goalCreatedOn !== void 0) {
					category.goal_created_on = goalCreatedOn;
					category.goal_creation_month = goalCreatedOn;
				}
				if (categoryName) category.name = categoryName;
				await db.categories.put(category);
			}
			const existingItem = await db.sync_queue.where("[category_id+month]").equals([categoryId, "target"]).first();
			if (existingItem) if (existingItem.status === "pending" || existingItem.status === "failed") {
				existingItem.goal_type = goalType;
				existingItem.goal_target = goalTarget;
				existingItem.goal_target_month = goalTargetMonth;
				existingItem.goal_needs_whole_amount = goalNeedsWholeAmount;
				existingItem.goal_cadence = goalCadence;
				existingItem.goal_cadence_frequency = goalCadenceFrequency;
				existingItem.goal_day = goalDay;
				if (goalCreatedOn !== void 0) existingItem.goal_created_on = goalCreatedOn;
				existingItem.timestamp = Date.now();
				existingItem.status = "pending";
				await db.sync_queue.put(existingItem);
				this.addLog(`Collapsed target mutation in queue for "${categoryName || categoryId}"`, "info");
			} else {
				await db.sync_queue.add({
					category_id: categoryId,
					month: "target",
					goal_type: goalType,
					goal_target: goalTarget,
					goal_created_on: goalCreatedOn,
					goal_target_month: goalTargetMonth,
					goal_needs_whole_amount: goalNeedsWholeAmount,
					goal_cadence: goalCadence,
					goal_cadence_frequency: goalCadenceFrequency,
					goal_day: goalDay,
					status: "pending",
					timestamp: Date.now()
				});
				this.addLog(`Queued target mutation for "${categoryName || categoryId}" (Target was active in sync)`, "info");
			}
			else {
				await db.sync_queue.add({
					category_id: categoryId,
					month: "target",
					goal_type: goalType,
					goal_target: goalTarget,
					goal_created_on: goalCreatedOn,
					goal_target_month: goalTargetMonth,
					goal_needs_whole_amount: goalNeedsWholeAmount,
					goal_cadence: goalCadence,
					goal_cadence_frequency: goalCadenceFrequency,
					goal_day: goalDay,
					status: "pending",
					timestamp: Date.now()
				});
				this.addLog(`Queued target mutation for "${categoryName || categoryId}"`, "info");
			}
		});
		await this.updateQueueLength();
		if (this._isOnline) this.startSyncWorker();
	}
	/**
	* Instantly snoozes or unsnoozes a target config mutation in the monthly budget record.
	* Queues a sync queue item to update YNAB's server.
	*/
	async snoozeTarget(categoryId, month, isSnoozed, categoryName) {
		const snoozeVal = isSnoozed ? (/* @__PURE__ */ new Date()).toISOString() : null;
		this.addLog(`Local write: ${isSnoozed ? "Snoozing" : "Unsnoozing"} target for "${categoryName}" in ${month}`, "info");
		const apiMonth = month.length === 7 ? `${month}-01` : month;
		budgetRepository.optimisticSnoozeUpdate(categoryId, apiMonth, isSnoozed);
		await db.transaction("rw", [db.sync_queue, db.monthly_budgets], async () => {
			const budget = await db.monthly_budgets.get([categoryId, apiMonth]);
			if (budget) {
				budget.goal_snoozed_at = snoozeVal;
				await db.monthly_budgets.put(budget);
			} else await db.monthly_budgets.put({
				category_id: categoryId,
				month: apiMonth,
				budgeted: 0,
				activity: 0,
				balance: 0,
				goal_snoozed_at: snoozeVal
			});
			const queueMonthKey = `${apiMonth}_snooze`;
			const existingItem = await db.sync_queue.where("[category_id+month]").equals([categoryId, queueMonthKey]).first();
			if (existingItem) if (existingItem.status === "pending" || existingItem.status === "failed") {
				existingItem.goal_snoozed_at = snoozeVal;
				existingItem.timestamp = Date.now();
				existingItem.status = "pending";
				await db.sync_queue.put(existingItem);
			} else await db.sync_queue.add({
				category_id: categoryId,
				month: queueMonthKey,
				goal_snoozed_at: snoozeVal,
				status: "pending",
				timestamp: Date.now()
			});
			else await db.sync_queue.add({
				category_id: categoryId,
				month: queueMonthKey,
				goal_snoozed_at: snoozeVal,
				status: "pending",
				timestamp: Date.now()
			});
		});
		await this.updateQueueLength();
		if (this._isOnline) this.startSyncWorker();
	}
	/**
	* Instantly queues a category note mutation in the sync queue.
	* Collapses/overwrites existing pending note configurations for the category.
	*/
	async updateNote(categoryId, note, categoryName) {
		this.addLog(`Local write: Queueing category note update for "${categoryName}" to YNAB`, "info");
		await db.transaction("rw", [db.sync_queue, db.categories], async () => {
			const category = await db.categories.get(categoryId);
			if (category) {
				category.note = note;
				await db.categories.put(category);
			}
			const existingItem = await db.sync_queue.where("[category_id+month]").equals([categoryId, "note"]).first();
			if (existingItem) if (existingItem.status === "pending" || existingItem.status === "failed") {
				existingItem.note = note;
				existingItem.timestamp = Date.now();
				existingItem.status = "pending";
				await db.sync_queue.put(existingItem);
				this.addLog(`Collapsed note mutation in queue for "${categoryName}"`, "info");
			} else {
				await db.sync_queue.add({
					category_id: categoryId,
					month: "note",
					note,
					status: "pending",
					timestamp: Date.now()
				});
				this.addLog(`Queued note mutation for "${categoryName}" (Note was active in sync)`, "info");
			}
			else {
				await db.sync_queue.add({
					category_id: categoryId,
					month: "note",
					note,
					status: "pending",
					timestamp: Date.now()
				});
				this.addLog(`Queued note mutation for "${categoryName}"`, "info");
			}
		});
		await this.updateQueueLength();
		if (this._isOnline) this.startSyncWorker();
	}
	/**
	* Instantly queues a month note mutation in the sync queue.
	* Collapses/overwrites existing pending month notes for the month.
	*/
	async updateMonthNote(month, note) {
		this.addLog(`Local write: Queueing month note update for ${month} to YNAB`, "info");
		await db.transaction("rw", [db.sync_queue, db.monthly_metadata], async () => {
			let metadata = await db.monthly_metadata.get(month);
			if (!metadata) metadata = {
				month,
				income: 0,
				to_be_budgeted: 0,
				note: null
			};
			metadata.note = note;
			await db.monthly_metadata.put(metadata);
			const existingItem = await db.sync_queue.where("[category_id+month]").equals([month, "month_note"]).first();
			if (existingItem) if (existingItem.status === "pending" || existingItem.status === "failed") {
				existingItem.note = note;
				existingItem.timestamp = Date.now();
				existingItem.status = "pending";
				await db.sync_queue.put(existingItem);
				this.addLog(`Collapsed month note mutation in queue for ${month}`, "info");
			} else {
				await db.sync_queue.add({
					category_id: month,
					month: "month_note",
					note,
					status: "pending",
					timestamp: Date.now()
				});
				this.addLog(`Queued month note mutation for ${month} (Note was active in sync)`, "info");
			}
			else {
				await db.sync_queue.add({
					category_id: month,
					month: "month_note",
					note,
					status: "pending",
					timestamp: Date.now()
				});
				this.addLog(`Queued month note mutation for ${month}`, "info");
			}
		});
		await this.updateQueueLength();
		if (this._isOnline) this.startSyncWorker();
	}
	/**
	* Instantly renames a category in memory and IndexedDB, then queues a sync mutation.
	*/
	async renameCategory(categoryId, newName) {
		const trimmedName = newName.trim();
		if (!trimmedName) return;
		this.addLog(`Local write: Renaming category ${categoryId} to "${trimmedName}"`, "info");
		budgetRepository.optimisticRenameCategory(categoryId, trimmedName);
		await db.transaction("rw", [db.sync_queue, db.categories], async () => {
			const category = await db.categories.get(categoryId);
			if (category) {
				category.name = trimmedName;
				await db.categories.put(category);
			}
			const existingItem = await db.sync_queue.where("[category_id+month]").equals([categoryId, "rename_category"]).first();
			if (existingItem) if (existingItem.status === "pending" || existingItem.status === "failed") {
				existingItem.category_name = trimmedName;
				existingItem.timestamp = Date.now();
				existingItem.status = "pending";
				await db.sync_queue.put(existingItem);
			} else await db.sync_queue.add({
				category_id: categoryId,
				month: "rename_category",
				category_name: trimmedName,
				status: "pending",
				timestamp: Date.now()
			});
			else await db.sync_queue.add({
				category_id: categoryId,
				month: "rename_category",
				category_name: trimmedName,
				status: "pending",
				timestamp: Date.now()
			});
		});
		await this.updateQueueLength();
		if (this._isOnline) this.startSyncWorker();
	}
	/**
	* Instantly marks a category as hidden in memory and IndexedDB, then queues a sync mutation.
	*/
	async hideCategory(categoryId) {
		this.addLog(`Local write: Hiding category ${categoryId}`, "info");
		budgetRepository.optimisticHideCategory(categoryId);
		await db.transaction("rw", [db.sync_queue, db.categories], async () => {
			const category = await db.categories.get(categoryId);
			if (category) {
				category.hidden = true;
				await db.categories.put(category);
			}
			const existingItem = await db.sync_queue.where("[category_id+month]").equals([categoryId, "hide_category"]).first();
			if (existingItem) if (existingItem.status === "pending" || existingItem.status === "failed") {
				existingItem.is_hidden = true;
				existingItem.timestamp = Date.now();
				existingItem.status = "pending";
				await db.sync_queue.put(existingItem);
			} else await db.sync_queue.add({
				category_id: categoryId,
				month: "hide_category",
				is_hidden: true,
				status: "pending",
				timestamp: Date.now()
			});
			else await db.sync_queue.add({
				category_id: categoryId,
				month: "hide_category",
				is_hidden: true,
				status: "pending",
				timestamp: Date.now()
			});
		});
		await this.updateQueueLength();
		if (this._isOnline) this.startSyncWorker();
	}
	/**
	* Instantly unhides a category in memory and IndexedDB, then queues a sync mutation.
	*/
	async unhideCategory(categoryId) {
		this.addLog(`Local write: Unhiding category ${categoryId}`, "info");
		budgetRepository.optimisticUnhideCategory(categoryId);
		await db.transaction("rw", [db.sync_queue, db.categories], async () => {
			const category = await db.categories.get(categoryId);
			if (category) {
				category.hidden = false;
				await db.categories.put(category);
			}
			const existingItem = await db.sync_queue.where("[category_id+month]").equals([categoryId, "unhide_category"]).first();
			if (existingItem) if (existingItem.status === "pending" || existingItem.status === "failed") {
				existingItem.is_hidden = false;
				existingItem.timestamp = Date.now();
				existingItem.status = "pending";
				await db.sync_queue.put(existingItem);
			} else await db.sync_queue.add({
				category_id: categoryId,
				month: "unhide_category",
				is_hidden: false,
				status: "pending",
				timestamp: Date.now()
			});
			else await db.sync_queue.add({
				category_id: categoryId,
				month: "unhide_category",
				is_hidden: false,
				status: "pending",
				timestamp: Date.now()
			});
		});
		await this.updateQueueLength();
		if (this._isOnline) this.startSyncWorker();
	}
	/**
	* Dispatches category deletion to YNAB native budget service / sync queue.
	*/
	async deleteCategory(categoryId) {
		this.addLog(`Local write: Deleting category ${categoryId}`, "info");
		budgetRepository.optimisticDeleteCategory(categoryId);
		await db.transaction("rw", [db.sync_queue, db.categories], async () => {
			const category = await db.categories.get(categoryId);
			if (category) {
				category.deleted = true;
				await db.categories.put(category);
			}
			await db.sync_queue.add({
				category_id: categoryId,
				month: "delete_category",
				status: "pending",
				timestamp: Date.now()
			});
		});
		await this.updateQueueLength();
		if (this._isOnline) this.startSyncWorker();
	}
	/**
	* Instantly creates a new category within a group in memory and IndexedDB, then queues a sync mutation.
	*/
	async createCategory(groupId, name) {
		const trimmedName = name.trim();
		if (!trimmedName) throw new Error("Category name cannot be empty");
		const categoryId = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `cat_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
		this.addLog(`Local write: Creating category "${trimmedName}" in group ${groupId} (${categoryId})`, "info");
		const newCategory = {
			category_id: categoryId,
			group_id: groupId,
			name: trimmedName,
			hidden: false,
			deleted: false,
			sort_order: budgetRepository.categories.filter((c) => c.group_id === groupId).reduce((max, c) => Math.max(max, c.sort_order ?? 0), 0) + 1e3
		};
		budgetRepository.optimisticAddCategory(newCategory);
		await db.transaction("rw", [
			db.sync_queue,
			db.categories,
			db.monthly_budgets,
			db.monthly_metadata
		], async () => {
			await db.categories.put(newCategory);
			const months = await db.monthly_metadata.toCollection().primaryKeys();
			if (months.length > 0) {
				const initialBudgets = months.map((m) => ({
					category_id: categoryId,
					month: m,
					budgeted: 0,
					activity: 0,
					balance: 0
				}));
				await db.monthly_budgets.bulkPut(initialBudgets);
			}
			await db.sync_queue.add({
				category_id: categoryId,
				category_group_id: groupId,
				category_name: trimmedName,
				month: "create_category",
				status: "pending",
				timestamp: Date.now()
			});
		});
		await this.updateQueueLength();
		if (this._isOnline) this.startSyncWorker();
		return newCategory;
	}
	/**
	* Instantly renames a category group in memory and IndexedDB, then queues a sync mutation.
	*/
	async renameCategoryGroup(groupId, newName) {
		const trimmedName = newName.trim();
		if (!trimmedName) return;
		this.addLog(`Local write: Renaming category group ${groupId} to "${trimmedName}"`, "info");
		budgetRepository.optimisticRenameCategoryGroup(groupId, trimmedName);
		await db.transaction("rw", [db.sync_queue, db.category_groups], async () => {
			const group = await db.category_groups.get(groupId);
			if (group) {
				group.name = trimmedName;
				await db.category_groups.put(group);
			}
			const existingItem = await db.sync_queue.where("[category_id+month]").equals([groupId, "rename_master_category"]).first();
			if (existingItem) if (existingItem.status === "pending" || existingItem.status === "failed") {
				existingItem.category_name = trimmedName;
				existingItem.timestamp = Date.now();
				existingItem.status = "pending";
				await db.sync_queue.put(existingItem);
			} else await db.sync_queue.add({
				category_id: groupId,
				month: "rename_master_category",
				category_name: trimmedName,
				status: "pending",
				timestamp: Date.now()
			});
			else await db.sync_queue.add({
				category_id: groupId,
				month: "rename_master_category",
				category_name: trimmedName,
				status: "pending",
				timestamp: Date.now()
			});
		});
		await this.updateQueueLength();
		if (this._isOnline) this.startSyncWorker();
	}
	/**
	* Instantly marks a category group as hidden in memory and IndexedDB, then queues a sync mutation.
	*/
	async hideCategoryGroup(groupId) {
		this.addLog(`Local write: Hiding category group ${groupId}`, "info");
		budgetRepository.optimisticHideCategoryGroup(groupId);
		await db.transaction("rw", [db.sync_queue, db.category_groups], async () => {
			const group = await db.category_groups.get(groupId);
			if (group) {
				group.hidden = true;
				await db.category_groups.put(group);
			}
			const existingItem = await db.sync_queue.where("[category_id+month]").equals([groupId, "hide_master_category"]).first();
			if (existingItem) if (existingItem.status === "pending" || existingItem.status === "failed") {
				existingItem.is_hidden = true;
				existingItem.timestamp = Date.now();
				existingItem.status = "pending";
				await db.sync_queue.put(existingItem);
			} else await db.sync_queue.add({
				category_id: groupId,
				month: "hide_master_category",
				is_hidden: true,
				status: "pending",
				timestamp: Date.now()
			});
			else await db.sync_queue.add({
				category_id: groupId,
				month: "hide_master_category",
				is_hidden: true,
				status: "pending",
				timestamp: Date.now()
			});
		});
		await this.updateQueueLength();
		if (this._isOnline) this.startSyncWorker();
	}
	/**
	* Instantly unhides a category group in memory and IndexedDB, then queues a sync mutation.
	*/
	async unhideCategoryGroup(groupId) {
		this.addLog(`Local write: Unhiding category group ${groupId}`, "info");
		budgetRepository.optimisticUnhideCategoryGroup(groupId);
		await db.transaction("rw", [db.sync_queue, db.category_groups], async () => {
			const group = await db.category_groups.get(groupId);
			if (group) {
				group.hidden = false;
				await db.category_groups.put(group);
			}
			const existingItem = await db.sync_queue.where("[category_id+month]").equals([groupId, "unhide_master_category"]).first();
			if (existingItem) if (existingItem.status === "pending" || existingItem.status === "failed") {
				existingItem.is_hidden = false;
				existingItem.timestamp = Date.now();
				existingItem.status = "pending";
				await db.sync_queue.put(existingItem);
			} else await db.sync_queue.add({
				category_id: groupId,
				month: "unhide_master_category",
				is_hidden: false,
				status: "pending",
				timestamp: Date.now()
			});
			else await db.sync_queue.add({
				category_id: groupId,
				month: "unhide_master_category",
				is_hidden: false,
				status: "pending",
				timestamp: Date.now()
			});
		});
		await this.updateQueueLength();
		if (this._isOnline) this.startSyncWorker();
	}
	/**
	* Dispatches category group deletion to YNAB native budget service / sync queue.
	*/
	async deleteCategoryGroup(groupId) {
		this.addLog(`Local write: Deleting category group ${groupId}`, "info");
		budgetRepository.optimisticDeleteCategoryGroup(groupId);
		await db.transaction("rw", [
			db.sync_queue,
			db.category_groups,
			db.categories
		], async () => {
			const group = await db.category_groups.get(groupId);
			if (group) {
				group.deleted = true;
				await db.category_groups.put(group);
			}
			const childCats = await db.categories.where("group_id").equals(groupId).toArray();
			for (const c of childCats) c.deleted = true;
			if (childCats.length > 0) await db.categories.bulkPut(childCats);
			await db.sync_queue.add({
				category_id: groupId,
				month: "delete_master_category",
				status: "pending",
				timestamp: Date.now()
			});
		});
		await this.updateQueueLength();
		if (this._isOnline) this.startSyncWorker();
	}
	/**
	* Resets any items marked as 'syncing' back to 'pending' on startup.
	*/
	async resetInterruptedSyncs() {
		await db.transaction("rw", [db.sync_queue], async () => {
			const interrupted = await db.sync_queue.where("status").equals("syncing").toArray();
			for (const item of interrupted) {
				item.status = "pending";
				await db.sync_queue.put(item);
			}
			if (interrupted.length > 0) this.addLog(`Reset ${interrupted.length} interrupted sync operations back to pending.`, "info");
		});
	}
	/**
	* Refreshes the Svelte-reactive queueLength property from IndexedDB.
	*/
	async updateQueueLength() {
		const activeId = emberSync.activeBudgetId;
		if (activeId) {
			const activeCount = await db.sync_queue.where("budget_id").equals(activeId).count();
			const untaggedCount = await db.sync_queue.filter((i) => !i.budget_id).count();
			this._queueLength = activeCount + untaggedCount;
		} else this._queueLength = await db.sync_queue.count();
	}
	/**
	* Starts the background sync worker if it isn't already running.
	*/
	startSyncWorker() {
		if (this._isWorkerRunning) return;
		this._isWorkerRunning = true;
		this.runWorkerLoop().catch((err) => {
			console.error("Error in sync worker loop:", err);
			this.addLog(`Sync worker error: ${err.message}`, "error");
			this._status = "error";
			this._isWorkerRunning = false;
		});
	}
	/**
	* Persistent loop that processes queue items one-by-one with a throttled delay.
	*/
	runWorkerLoop = async () => {
		this.addLog("Sync worker loop started.", "info");
		while (this._isOnline) if (budgetRepository.isEmberSyncMode || typeof window !== "undefined" && window.isEmberSyncMode === true) {
			const allPending = await db.sync_queue.where("status").anyOf("pending", "failed").toArray();
			const currentBudgetId = emberSync.activeBudgetId;
			const pendingItems = currentBudgetId ? allPending.filter((i) => !i.budget_id || i.budget_id === currentBudgetId) : allPending;
			if (pendingItems.length === 0) {
				this._status = "idle";
				this._processingId = void 0;
				this.addLog("Queue processed completely. Sync worker idling.", "success");
				break;
			}
			this._status = "syncing";
			if (pendingItems.length === 1) {
				const cat = await db.categories.get(pendingItems[0].category_id);
				const catName = cat ? cat.name : pendingItems[0].category_id;
				this.addLog(`Sync worker: Processing operation for "${catName}" (${pendingItems[0].month})`, "info");
			} else this.addLog(`Sync worker: Batch processing ${pendingItems.length} pending operations for YNAB...`, "info");
			await db.transaction("rw", [db.sync_queue], async () => {
				for (const item of pendingItems) {
					item.status = "syncing";
					await db.sync_queue.put(item);
				}
			});
			const batchPayloads = pendingItems.map((item) => {
				if (item.month === "target") return {
					type: "target",
					categoryId: item.category_id,
					goalType: item.goal_type || null,
					goalTarget: item.goal_target || 0,
					goalCreatedOn: item.goal_created_on || null,
					goalTargetMonth: item.goal_target_month || null,
					goalNeedsWholeAmount: item.goal_needs_whole_amount || false,
					goalCadence: item.goal_cadence ?? null,
					goalCadenceFrequency: item.goal_cadence_frequency ?? null,
					goalDay: item.goal_day ?? null
				};
				else if (item.month === "note") return {
					type: "note",
					categoryId: item.category_id,
					note: item.note || null
				};
				else if (item.month === "month_note") return {
					type: "month_note",
					categoryId: item.category_id,
					month: item.category_id,
					note: item.note || null
				};
				else if (item.month === "rename_category" || item.month === "rename") return {
					type: "rename_category",
					categoryId: item.category_id,
					name: item.category_name || ""
				};
				else if (item.month === "rename_master_category" || item.month === "rename_group") return {
					type: "rename_master_category",
					categoryId: item.category_id,
					name: item.category_name || ""
				};
				else if (item.month === "hide_category" || item.month === "hide") return {
					type: "hide_category",
					categoryId: item.category_id
				};
				else if (item.month === "unhide_category" || item.month === "unhide") return {
					type: "unhide_category",
					categoryId: item.category_id
				};
				else if (item.month === "hide_master_category" || item.month === "hide_group") return {
					type: "hide_master_category",
					categoryId: item.category_id
				};
				else if (item.month === "unhide_master_category" || item.month === "unhide_group") return {
					type: "unhide_master_category",
					categoryId: item.category_id
				};
				else if (item.month === "delete_category" || item.month === "delete") return {
					type: "delete_category",
					categoryId: item.category_id
				};
				else if (item.month === "delete_master_category" || item.month === "delete_group") return {
					type: "delete_master_category",
					categoryId: item.category_id
				};
				else if (item.month === "create_category" || item.month === "create") return {
					type: "create_category",
					categoryId: item.category_id,
					groupId: item.category_group_id,
					name: item.category_name || "New Category"
				};
				else if (item.month.endsWith("_snooze")) {
					const realMonth = item.month.replace("_snooze", "");
					return {
						type: "snooze",
						categoryId: item.category_id,
						month: realMonth,
						isSnoozed: item.goal_snoozed_at !== null && item.goal_snoozed_at !== void 0
					};
				} else return {
					type: "budget",
					categoryId: item.category_id,
					month: item.month,
					targetBudgeted: item.budgeted || 0
				};
			});
			const batchId = generateUUID();
			const itemIds = pendingItems.map((i) => i.id).filter((id) => id !== void 0);
			const ackPromise = new Promise((resolve) => {
				this.inFlightBatchResolvers.set(batchId, resolve);
			});
			const timeoutPromise = new Promise((resolve) => {
				setTimeout(() => {
					resolve({
						success: false,
						error: "Timed out waiting for Ember bridge acknowledgement (8s)"
					});
				}, 8e3);
			});
			try {
				await emberSync.applyNativeBatchWrite({
					batchId,
					items: batchPayloads
				});
				const result = await Promise.race([ackPromise, timeoutPromise]);
				this.inFlightBatchResolvers.delete(batchId);
				if (!this._isOnline) {
					await db.transaction("rw", [db.sync_queue], async () => {
						for (const item of pendingItems) {
							item.status = "pending";
							await db.sync_queue.put(item);
						}
					});
					this.addLog("Sync worker aborted: Disconnected during batch patch. Moved items back to queue.", "warn");
					break;
				}
				if (result.success) {
					for (const item of pendingItems) if (item.budgeted !== void 0 && item.category_id && item.month) emberSync.recordRecentEdit(item.category_id, item.month, item.budgeted, item.budget_id ?? emberSync.activeBudgetId);
					await db.sync_queue.bulkDelete(itemIds);
					this._lastRequestTimestamp = Date.now();
					await this.updateQueueLength();
					if (pendingItems.length === 1) {
						const cat = await db.categories.get(pendingItems[0].category_id);
						const catName = cat ? cat.name : pendingItems[0].category_id;
						this.addLog(`YNAB API Accepted patch! Synced "${catName}" for ${pendingItems[0].month}.`, "success");
					} else this.addLog(`YNAB API Accepted batch! Synced ${pendingItems.length} category operations in 1 pass.`, "success");
				} else {
					await db.transaction("rw", [db.sync_queue], async () => {
						for (const item of pendingItems) {
							item.status = "failed";
							item.errorMessage = result.error;
							await db.sync_queue.put(item);
						}
					});
					this.addLog(`Sync batch patch failed: ${result.error}`, "error");
					this._status = "error";
					break;
				}
			} catch (err) {
				this.inFlightBatchResolvers.delete(batchId);
				await db.transaction("rw", [db.sync_queue], async () => {
					for (const item of pendingItems) {
						item.status = "failed";
						item.errorMessage = err.message;
						await db.sync_queue.put(item);
					}
				});
				this.addLog(`Sync batch patch failed: ${err.message}`, "error");
				this._status = "error";
				break;
			}
		} else {
			const nextItem = await db.sync_queue.where("status").anyOf("pending", "failed").first();
			if (!nextItem) {
				this._status = "idle";
				this._processingId = void 0;
				this.addLog("Queue processed completely. Sync worker idling.", "success");
				break;
			}
			const timeSinceLastRequest = Date.now() - this._lastRequestTimestamp;
			const requiredDelay = this._throttleSeconds * 1e3;
			if (requiredDelay > 0 && timeSinceLastRequest < requiredDelay) {
				const waitTime = requiredDelay - timeSinceLastRequest;
				this.addLog(`Rate-limit spacing: Pausing for ${(waitTime / 1e3).toFixed(1)}s to protect API limit...`, "info");
				await new Promise((resolve) => setTimeout(resolve, waitTime));
			}
			if (!this._isOnline) break;
			const category = await db.categories.get(nextItem.category_id);
			const categoryName = category ? category.name : nextItem.category_id;
			this._status = "syncing";
			this._processingId = nextItem.id;
			nextItem.status = "syncing";
			await db.sync_queue.put(nextItem);
			try {
				await new Promise((resolve) => setTimeout(resolve, 800));
				if (!this._isOnline) {
					nextItem.status = "pending";
					await db.sync_queue.put(nextItem);
					this.addLog(`Sync worker aborted: Disconnected while patching "${categoryName}". Moved back to queue.`, "warn");
					break;
				}
				if (nextItem.id !== void 0) await db.sync_queue.delete(nextItem.id);
				this._lastRequestTimestamp = Date.now();
				await this.updateQueueLength();
				this.addLog(`API Accepted patch! Synced "${categoryName}" for ${nextItem.month}.`, "success");
			} catch (err) {
				nextItem.status = "failed";
				await db.sync_queue.put(nextItem);
				this.addLog(`Sync patch failed for "${categoryName}": ${err.message}`, "error");
				this._status = "error";
				break;
			}
		}
		this._isWorkerRunning = false;
	};
	/**
	* Wipes the database and loads the programmatic mock YNAB response.
	*/
	async resetToMockData(payload) {
		this.addLog("Resetting IndexedDB and applying standard YNAB mock response...", "warn");
		await db.transaction("rw", [
			db.category_groups,
			db.categories,
			db.monthly_budgets,
			db.sync_queue,
			db.monthly_metadata
		], async () => {
			await db.category_groups.clear();
			await db.categories.clear();
			await db.monthly_budgets.clear();
			await db.sync_queue.clear();
			await db.monthly_metadata.clear();
		});
		await ingestYnabBudget(payload);
		await this.redistributeAllActiveGroupBudgets();
		await this.updateQueueLength();
		this.addLog("Database re-populated successfully. Ready!", "success");
	}
	/**
	* Deletes a specific item from the sync queue.
	*/
	async deleteQueueItem(id) {
		this.addLog(`Queue: Removing item ID ${id} manually.`, "warn");
		await db.sync_queue.delete(id);
		await this.updateQueueLength();
		if (this._queueLength === 0 && this._status === "error") this._status = "idle";
	}
	/**
	* Resets all failed queue items to pending and restarts the sync worker.
	*/
	async retryQueue() {
		this.addLog("Manual Action: Retrying all failed operations in sync queue.", "info");
		await db.transaction("rw", [db.sync_queue], async () => {
			const failedItems = await db.sync_queue.where("status").equals("failed").toArray();
			for (const item of failedItems) {
				item.status = "pending";
				await db.sync_queue.put(item);
			}
		});
		await this.updateQueueLength();
		this._status = "idle";
		if (this._isOnline) this.startSyncWorker();
	}
	/**
	* Scans all categories, groups, and months to find active group budgets,
	* and redistributes the category budgeted assignments if they don't match the current activity.
	*/
	async redistributeAllActiveGroupBudgets() {
		this.addLog("Sync Manager: Verifying group-level budget distributions...", "info");
		const categories = await db.categories.toArray();
		const groups = await db.category_groups.toArray();
		const months = [...new Set((await db.monthly_budgets.toArray()).map((b) => b.month))];
		if (months.length === 0) {
			this.addLog("Sync Manager: No monthly budgets found. Skipping verification.", "info");
			return;
		}
		let updatedCount = 0;
		for (const group of groups) {
			const groupCats = categories.filter((c) => c.group_id === group.group_id && !c.hidden && !c.deleted);
			if (groupCats.length === 0) continue;
			const parsedNotes = groupCats.map((cat) => parseCategoryNote(cat.note));
			for (const month of months) {
				let active = false;
				let totalGroupBudget = null;
				for (const parsed of parsedNotes) {
					const status = getGroupBudgetStatus(parsed.settings, month);
					if (status.active) {
						active = true;
						totalGroupBudget = status.amount;
						break;
					}
				}
				if (!active) continue;
				const targetGroupBudget = totalGroupBudget ?? 0;
				const currentBudgets = [];
				for (const cat of groupCats) {
					let b = await db.monthly_budgets.get([cat.category_id, month]);
					if (!b) b = {
						category_id: cat.category_id,
						month,
						budgeted: 0,
						activity: 0,
						balance: 0
					};
					currentBudgets.push(b);
				}
				const currentSum = currentBudgets.reduce((sum, cb) => sum + cb.budgeted, 0);
				if (Math.abs(currentSum - targetGroupBudget) > .01) {
					updatedCount++;
					this.addLog(`Redistributing mismatch in group "${group.name}" for ${month}: Budget = $${targetGroupBudget.toFixed(2)}`, "info");
					const averageSpendings = [];
					for (const cat of groupCats) {
						const avg = await this.getAverageSpending(cat.category_id, month);
						averageSpendings.push(avg);
					}
					const expectedAssignments = this.calculateRatioDistribution(targetGroupBudget, averageSpendings);
					await db.transaction("rw", [db.monthly_budgets, db.sync_queue], async () => {
						for (let i = 0; i < groupCats.length; i++) {
							const cat = groupCats[i];
							const newBudgeted = expectedAssignments[i];
							const targetBudget = currentBudgets[i];
							const oldBudgeted = targetBudget.budgeted;
							const delta = newBudgeted - oldBudgeted;
							targetBudget.budgeted = newBudgeted;
							targetBudget.balance = (targetBudget.balance ?? 0) + delta;
							await db.monthly_budgets.put(targetBudget);
							if (Math.abs(newBudgeted - oldBudgeted) > .001) {
								const existingItem = await db.sync_queue.where("[category_id+month]").equals([cat.category_id, month]).first();
								if (existingItem) if (existingItem.status === "pending" || existingItem.status === "failed") {
									existingItem.budgeted = newBudgeted;
									existingItem.timestamp = Date.now();
									existingItem.status = "pending";
									await db.sync_queue.put(existingItem);
								} else await db.sync_queue.add({
									category_id: cat.category_id,
									month,
									budgeted: newBudgeted,
									status: "pending",
									timestamp: Date.now()
								});
								else await db.sync_queue.add({
									category_id: cat.category_id,
									month,
									budgeted: newBudgeted,
									status: "pending",
									timestamp: Date.now()
								});
							}
						}
					});
				}
			}
		}
		if (updatedCount > 0) {
			await this.updateQueueLength();
			if (this.isOnline) this.startSyncWorker();
		}
		this.addLog("Sync Manager: Group-level budget verification completed.", "success");
	}
	async getAverageSpending(categoryId, month) {
		const trailingMonths = getTrailing12Months(month);
		const matched = (await db.monthly_budgets.where("category_id").equals(categoryId).toArray()).filter((b) => trailingMonths.includes(b.month));
		if (matched.length === 0) return 0;
		const sum = matched.reduce((acc, curr) => acc + (curr && typeof curr.activity === "number" ? Math.max(0, -curr.activity) : 0), 0);
		return parseFloat((sum / matched.length).toFixed(2));
	}
	calculateRatioDistribution(totalAmount, averageSpendings) {
		const n = averageSpendings.length;
		if (n === 0) return [];
		const totalAvgSpending = averageSpendings.reduce((sum, s) => sum + s, 0);
		if (totalAvgSpending <= .001) {
			const base = parseFloat((totalAmount / n).toFixed(2));
			const assignments = new Array(n).fill(base);
			const currentSum = assignments.reduce((sum, a) => sum + a, 0);
			const diff = parseFloat((totalAmount - currentSum).toFixed(2));
			if (Math.abs(diff) > .001) assignments[0] = parseFloat((assignments[0] + diff).toFixed(2));
			return assignments;
		}
		const assignments = averageSpendings.map((avg) => {
			const ratio = avg / totalAvgSpending;
			return parseFloat((totalAmount * ratio).toFixed(2));
		});
		const currentSum = assignments.reduce((sum, a) => sum + a, 0);
		const diff = parseFloat((totalAmount - currentSum).toFixed(2));
		if (Math.abs(diff) > .001) {
			let maxVal = -1;
			let maxIdx = 0;
			for (let i = 0; i < n; i++) if (averageSpendings[i] > maxVal) {
				maxVal = averageSpendings[i];
				maxIdx = i;
			}
			assignments[maxIdx] = parseFloat((assignments[maxIdx] + diff).toFixed(2));
		}
		return assignments;
	}
	calculateDrawdownDistribution(oldAssignments, balances, reductionAmount) {
		const n = oldAssignments.length;
		if (n === 0) return [];
		const positiveBalances = balances.map((b) => Math.max(0, b));
		const totalPositiveBalance = positiveBalances.reduce((sum, b) => sum + b, 0);
		let shares;
		if (totalPositiveBalance > .001) shares = positiveBalances.map((b) => b / totalPositiveBalance * reductionAmount);
		else {
			const totalOldAssignment = oldAssignments.reduce((sum, a) => sum + a, 0);
			if (totalOldAssignment > .001) shares = oldAssignments.map((a) => a / totalOldAssignment * reductionAmount);
			else shares = new Array(n).fill(reductionAmount / n);
		}
		const newAssignments = oldAssignments.map((oldVal, idx) => {
			const val = oldVal - shares[idx];
			return Math.max(0, parseFloat(val.toFixed(2)));
		});
		const currentSum = newAssignments.reduce((sum, a) => sum + a, 0);
		const targetTotal = oldAssignments.reduce((sum, a) => sum + a, 0) - reductionAmount;
		const diff = parseFloat((targetTotal - currentSum).toFixed(2));
		if (Math.abs(diff) > .001) {
			let maxVal = -1;
			let maxIdx = 0;
			for (let i = 0; i < n; i++) if (newAssignments[i] > maxVal) {
				maxVal = newAssignments[i];
				maxIdx = i;
			}
			newAssignments[maxIdx] = Math.max(0, parseFloat((newAssignments[maxIdx] + diff).toFixed(2)));
		}
		return newAssignments;
	}
	calculateEqualDistribution(totalAmount, spendings) {
		const n = spendings.length;
		if (n === 0) return [];
		const totalSpending = spendings.reduce((sum, s) => sum + s, 0);
		if (totalSpending > totalAmount) {
			const shareOfShortage = (totalSpending - totalAmount) / n;
			return spendings.map((s) => {
				const assigned = s - shareOfShortage;
				return Math.max(0, parseFloat(assigned.toFixed(2)));
			});
		}
		const assignments = new Array(n).fill(0);
		const isConstrained = new Array(n).fill(false);
		let remainingAmount = totalAmount;
		while (true) {
			let unconstrainedCount = 0;
			for (let i = 0; i < n; i++) if (!isConstrained[i]) unconstrainedCount++;
			if (unconstrainedCount === 0) break;
			const fairShare = remainingAmount / unconstrainedCount;
			let maxSpendingIdx = -1;
			let maxSpending = -1;
			for (let i = 0; i < n; i++) if (!isConstrained[i] && spendings[i] > fairShare && spendings[i] > maxSpending) {
				maxSpending = spendings[i];
				maxSpendingIdx = i;
			}
			if (maxSpendingIdx !== -1) {
				assignments[maxSpendingIdx] = spendings[maxSpendingIdx];
				isConstrained[maxSpendingIdx] = true;
				remainingAmount -= spendings[maxSpendingIdx];
			} else {
				for (let i = 0; i < n; i++) if (!isConstrained[i]) assignments[i] = parseFloat(fairShare.toFixed(2));
				break;
			}
		}
		const currentSum = assignments.reduce((sum, a) => sum + a, 0);
		const diff = parseFloat((totalAmount - currentSum).toFixed(2));
		if (Math.abs(diff) > .001) for (let i = 0; i < n; i++) {
			const potential = assignments[i] + diff;
			if (potential >= spendings[i] || totalSpending > totalAmount) {
				assignments[i] = parseFloat(potential.toFixed(2));
				break;
			}
		}
		return assignments;
	}
};
var syncManager = new SyncManager();
function getTrailing12Months(monthStr) {
	const monthsList = [];
	let current = monthStr;
	for (let i = 0; i < 12; i++) {
		current = getPreviousMonthStr(current);
		monthsList.push(current);
	}
	return monthsList;
}
function getPreviousMonthStr(monthStr) {
	const [yStr, mStr, dStr] = monthStr.split("-");
	let y = parseInt(yStr);
	let m = parseInt(mStr);
	m--;
	if (m < 1) {
		m = 12;
		y--;
	}
	return dStr !== void 0 ? `${y}-${String(m).padStart(2, "0")}-01` : `${y}-${String(m).padStart(2, "0")}`;
}
delegate(["click"]);
//#endregion
//#region node_modules/@lucide/svelte/dist/defaultAttributes.js
/**
* @file
* @license @lucide/svelte v1.16.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var defaultAttributes = {
	xmlns: "http://www.w3.org/2000/svg",
	width: 24,
	height: 24,
	viewBox: "0 0 24 24",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": 2,
	"stroke-linecap": "round",
	"stroke-linejoin": "round"
};
//#endregion
//#region node_modules/@lucide/svelte/dist/utils/hasA11yProp.js
/**
* @file
* @license @lucide/svelte v1.16.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
/**
* Check if a component has an accessibility prop
*
* @param {object} props
* @returns {boolean} Whether the component has an accessibility prop
*/
var hasA11yProp = (props) => {
	for (const prop in props) if (prop.startsWith("aria-") || prop === "role" || prop === "title") return true;
	return false;
};
//#endregion
//#region node_modules/@lucide/svelte/dist/context.js
/**
* @file
* @license @lucide/svelte v1.16.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var LucideContext = Symbol("lucide-context");
var getLucideContext = () => getContext(LucideContext);
//#endregion
//#region node_modules/@lucide/svelte/dist/Icon.svelte
var root$8 = /* @__PURE__ */ from_svg(`<svg><!><!></svg>`);
function Icon($$anchor, $$props) {
	push($$props, true);
	const globalProps = getLucideContext() ?? {};
	const color = prop($$props, "color", 19, () => globalProps.color ?? "currentColor"), size = prop($$props, "size", 19, () => globalProps.size ?? 24), strokeWidth = prop($$props, "strokeWidth", 19, () => globalProps.strokeWidth ?? 2), absoluteStrokeWidth = prop($$props, "absoluteStrokeWidth", 19, () => globalProps.absoluteStrokeWidth ?? false), iconNode = prop($$props, "iconNode", 19, () => []), props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy",
		"name",
		"color",
		"size",
		"strokeWidth",
		"absoluteStrokeWidth",
		"iconNode",
		"children"
	]);
	const calculatedStrokeWidth = /* @__PURE__ */ user_derived(() => absoluteStrokeWidth() ? Number(strokeWidth()) * 24 / Number(size()) : strokeWidth());
	var svg = root$8();
	attribute_effect(svg, ($0) => ({
		...defaultAttributes,
		...$0,
		...props,
		width: size(),
		height: size(),
		stroke: color(),
		"stroke-width": get(calculatedStrokeWidth),
		class: [
			"lucide-icon lucide",
			globalProps.class,
			$$props.name && `lucide-${$$props.name}`,
			$$props.class
		]
	}), [() => !$$props.children && !hasA11yProp(props) && { "aria-hidden": "true" }]);
	var node = child(svg);
	each(node, 17, iconNode, index, ($$anchor, $$item) => {
		var $$array = /* @__PURE__ */ user_derived(() => to_array(get($$item), 2));
		let tag = () => get($$array)[0];
		let attrs = () => get($$array)[1];
		var fragment = comment();
		element(first_child(fragment), tag, true, ($$element, $$anchor) => {
			attribute_effect($$element, () => ({ ...attrs() }));
		});
		append($$anchor, fragment);
	});
	snippet(sibling(node), () => $$props.children ?? noop);
	reset(svg);
	append($$anchor, svg);
	pop();
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/arrow-left.svelte
function Arrow_left($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [["path", { "d": "m12 19-7-7 7-7" }], ["path", { "d": "M19 12H5" }]];
	Icon($$anchor, spread_props({ name: "arrow-left" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/arrow-right.svelte
function Arrow_right($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [["path", { "d": "M5 12h14" }], ["path", { "d": "m12 5 7 7-7 7" }]];
	Icon($$anchor, spread_props({ name: "arrow-right" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/calendar.svelte
function Calendar($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [
		["path", { "d": "M8 2v4" }],
		["path", { "d": "M16 2v4" }],
		["rect", {
			"width": "18",
			"height": "18",
			"x": "3",
			"y": "4",
			"rx": "2"
		}],
		["path", { "d": "M3 10h18" }]
	];
	Icon($$anchor, spread_props({ name: "calendar" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/chevron-down.svelte
function Chevron_down($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [["path", { "d": "m6 9 6 6 6-6" }]];
	Icon($$anchor, spread_props({ name: "chevron-down" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/chevron-right.svelte
function Chevron_right($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [["path", { "d": "m9 18 6-6-6-6" }]];
	Icon($$anchor, spread_props({ name: "chevron-right" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/chevron-up.svelte
function Chevron_up($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [["path", { "d": "m18 15-6-6-6 6" }]];
	Icon($$anchor, spread_props({ name: "chevron-up" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/circle-check-big.svelte
function Circle_check_big($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [["path", { "d": "M21.801 10A10 10 0 1 1 17 3.335" }], ["path", { "d": "m9 11 3 3L22 4" }]];
	Icon($$anchor, spread_props({ name: "circle-check-big" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/circle-question-mark.svelte
function Circle_question_mark($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [
		["circle", {
			"cx": "12",
			"cy": "12",
			"r": "10"
		}],
		["path", { "d": "M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" }],
		["path", { "d": "M12 17h.01" }]
	];
	Icon($$anchor, spread_props({ name: "circle-question-mark" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/file-text.svelte
function File_text($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [
		["path", { "d": "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" }],
		["path", { "d": "M14 2v5a1 1 0 0 0 1 1h5" }],
		["path", { "d": "M10 9H8" }],
		["path", { "d": "M16 13H8" }],
		["path", { "d": "M16 17H8" }]
	];
	Icon($$anchor, spread_props({ name: "file-text" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/link.svelte
function Link($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [["path", { "d": "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" }], ["path", { "d": "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" }]];
	Icon($$anchor, spread_props({ name: "link" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/lock.svelte
function Lock($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [["rect", {
		"width": "18",
		"height": "11",
		"x": "3",
		"y": "11",
		"rx": "2",
		"ry": "2"
	}], ["path", { "d": "M7 11V7a5 5 0 0 1 10 0v4" }]];
	Icon($$anchor, spread_props({ name: "lock" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/refresh-cw.svelte
function Refresh_cw($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [
		["path", { "d": "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" }],
		["path", { "d": "M21 3v5h-5" }],
		["path", { "d": "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" }],
		["path", { "d": "M8 16H3v5" }]
	];
	Icon($$anchor, spread_props({ name: "refresh-cw" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/search.svelte
function Search($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [["path", { "d": "m21 21-4.34-4.34" }], ["circle", {
		"cx": "11",
		"cy": "11",
		"r": "8"
	}]];
	Icon($$anchor, spread_props({ name: "search" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/settings.svelte
function Settings($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [["path", { "d": "M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" }], ["circle", {
		"cx": "12",
		"cy": "12",
		"r": "3"
	}]];
	Icon($$anchor, spread_props({ name: "settings" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/sparkles.svelte
function Sparkles($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [
		["path", { "d": "M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" }],
		["path", { "d": "M20 2v4" }],
		["path", { "d": "M22 4h-4" }],
		["circle", {
			"cx": "4",
			"cy": "20",
			"r": "2"
		}]
	];
	Icon($$anchor, spread_props({ name: "sparkles" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/target.svelte
function Target($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [
		["circle", {
			"cx": "12",
			"cy": "12",
			"r": "10"
		}],
		["circle", {
			"cx": "12",
			"cy": "12",
			"r": "6"
		}],
		["circle", {
			"cx": "12",
			"cy": "12",
			"r": "2"
		}]
	];
	Icon($$anchor, spread_props({ name: "target" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/triangle-alert.svelte
function Triangle_alert($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [
		["path", { "d": "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" }],
		["path", { "d": "M12 9v4" }],
		["path", { "d": "M12 17h.01" }]
	];
	Icon($$anchor, spread_props({ name: "triangle-alert" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/unlink.svelte
function Unlink($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [
		["path", { "d": "m18.84 12.25 1.72-1.71h-.02a5.004 5.004 0 0 0-.12-7.07 5.006 5.006 0 0 0-6.95 0l-1.72 1.71" }],
		["path", { "d": "m5.17 11.75-1.71 1.71a5.004 5.004 0 0 0 .12 7.07 5.006 5.006 0 0 0 6.95 0l1.71-1.71" }],
		["line", {
			"x1": "8",
			"x2": "8",
			"y1": "2",
			"y2": "5"
		}],
		["line", {
			"x1": "2",
			"x2": "5",
			"y1": "8",
			"y2": "8"
		}],
		["line", {
			"x1": "16",
			"x2": "16",
			"y1": "19",
			"y2": "22"
		}],
		["line", {
			"x1": "19",
			"x2": "22",
			"y1": "16",
			"y2": "16"
		}]
	];
	Icon($$anchor, spread_props({ name: "unlink" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/x.svelte
function X($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [["path", { "d": "M18 6 6 18" }], ["path", { "d": "m6 6 12 12" }]];
	Icon($$anchor, spread_props({ name: "x" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region node_modules/@lucide/svelte/dist/icons/zap.svelte
function Zap($$anchor, $$props) {
	let props = /* @__PURE__ */ rest_props($$props, [
		"$$slots",
		"$$events",
		"$$legacy"
	]);
	const iconNode = [["path", { "d": "M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" }]];
	Icon($$anchor, spread_props({ name: "zap" }, () => props, { get iconNode() {
		return iconNode;
	} }));
}
//#endregion
//#region src/lib/components/InspectorCard.svelte
var root_1$7 = /* @__PURE__ */ from_html(`<button type="button" class="flex w-full cursor-pointer items-center justify-between px-0.5 text-left transition duration-150 outline-none focus:outline-none"><div class="flex items-center space-x-1.5 text-xs font-bold text-[var(--labelHeading,#0f172a)]"><!> <span> </span></div> <div class="flex items-center space-x-2"><!> <!></div></button>`);
var root_6$4 = /* @__PURE__ */ from_html(`<div class="flex items-center justify-between px-0.5"><div class="flex items-center space-x-1.5 text-xs font-bold text-[var(--labelHeading,#0f172a)]"><!> <span> </span></div> <!></div>`);
var root_9$4 = /* @__PURE__ */ from_html(`<div class="flex flex-col space-y-3"><!></div>`);
var root$7 = /* @__PURE__ */ from_html(`<div class="flex flex-col space-y-3 rounded-xl border border-[var(--ynab-separator-standard,#e2e8f0)] bg-[var(--backgroundPrimary,#ffffff)] p-3.5 font-sans text-[var(--labelPrimary,#1e293b)] shadow-sm"><!> <!></div>`);
function InspectorCard($$anchor, $$props) {
	let collapsible = prop($$props, "collapsible", 3, false), collapsed = prop($$props, "collapsed", 3, false);
	var div = root$7();
	var node = child(div);
	var consequent_3 = ($$anchor) => {
		var button = root_1$7();
		var div_1 = child(button);
		var node_1 = child(div_1);
		var consequent = ($$anchor) => {
			var fragment = comment();
			snippet(first_child(fragment), () => $$props.icon);
			append($$anchor, fragment);
		};
		if_block(node_1, ($$render) => {
			if ($$props.icon) $$render(consequent);
		});
		var span = sibling(node_1, 2);
		var text = child(span, true);
		reset(span);
		reset(div_1);
		var div_2 = sibling(div_1, 2);
		var node_3 = child(div_2);
		var consequent_1 = ($$anchor) => {
			var fragment_1 = comment();
			snippet(first_child(fragment_1), () => $$props.headerRight);
			append($$anchor, fragment_1);
		};
		if_block(node_3, ($$render) => {
			if ($$props.headerRight) $$render(consequent_1);
		});
		var node_5 = sibling(node_3, 2);
		var consequent_2 = ($$anchor) => {
			Chevron_down($$anchor, { class: "h-3.5 w-3.5 text-slate-500" });
		};
		var alternate = ($$anchor) => {
			Chevron_up($$anchor, { class: "h-3.5 w-3.5 text-slate-500" });
		};
		if_block(node_5, ($$render) => {
			if (collapsed()) $$render(consequent_2);
			else $$render(alternate, -1);
		});
		reset(div_2);
		reset(button);
		template_effect(() => set_text(text, $$props.title));
		delegated("click", button, function(...$$args) {
			$$props.onToggle?.apply(this, $$args);
		});
		append($$anchor, button);
	};
	var alternate_1 = ($$anchor) => {
		var div_3 = root_6$4();
		var div_4 = child(div_3);
		var node_6 = child(div_4);
		var consequent_4 = ($$anchor) => {
			var fragment_4 = comment();
			snippet(first_child(fragment_4), () => $$props.icon);
			append($$anchor, fragment_4);
		};
		if_block(node_6, ($$render) => {
			if ($$props.icon) $$render(consequent_4);
		});
		var span_1 = sibling(node_6, 2);
		var text_1 = child(span_1, true);
		reset(span_1);
		reset(div_4);
		var node_8 = sibling(div_4, 2);
		var consequent_5 = ($$anchor) => {
			var fragment_5 = comment();
			snippet(first_child(fragment_5), () => $$props.headerRight);
			append($$anchor, fragment_5);
		};
		if_block(node_8, ($$render) => {
			if ($$props.headerRight) $$render(consequent_5);
		});
		reset(div_3);
		template_effect(() => set_text(text_1, $$props.title));
		append($$anchor, div_3);
	};
	if_block(node, ($$render) => {
		if (collapsible()) $$render(consequent_3);
		else $$render(alternate_1, -1);
	});
	var node_10 = sibling(node, 2);
	var consequent_6 = ($$anchor) => {
		var div_5 = root_9$4();
		snippet(child(div_5), () => $$props.children ?? noop);
		reset(div_5);
		append($$anchor, div_5);
	};
	if_block(node_10, ($$render) => {
		if (!collapsible() || !collapsed()) $$render(consequent_6);
	});
	reset(div);
	append($$anchor, div);
}
delegate(["click"]);
//#endregion
//#region src/lib/components/GoalProgressBar.svelte
var root_2$5 = /* @__PURE__ */ from_html(`<div></div>`);
var root_1$6 = /* @__PURE__ */ from_html(`<div class="ynab-new-budget-bar-v2-section ynab-new-budget-bar-v2-section-funded h-full"></div>`);
var root_4$4 = /* @__PURE__ */ from_html(`<span> </span>`);
var root_5$2 = /* @__PURE__ */ from_html(`<div class="mt-1 text-[11px] text-slate-400"></div>`);
var root_7$3 = /* @__PURE__ */ from_html(`<div class="mt-0.5 text-[9px] text-slate-500"> </div>`);
var root_6$3 = /* @__PURE__ */ from_html(`<div class="mt-1.5 border-t border-slate-800/80 pt-1.5 text-[10px] leading-normal font-semibold text-slate-400"><div></div> <!></div>`);
var root_8$3 = /* @__PURE__ */ from_html(`<div class="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-ynab-bg-popover/95"></div> <div class="absolute bottom-full left-1/2 -z-10 mb-[1px] -translate-x-1/2 border-4 border-transparent border-b-slate-800/80"></div>`, 1);
var root_9$3 = /* @__PURE__ */ from_html(`<div class="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-ynab-bg-popover/95"></div> <div class="absolute top-full left-1/2 -z-10 mt-[1px] -translate-x-1/2 border-4 border-transparent border-t-slate-800/80"></div>`, 1);
var root_3$5 = /* @__PURE__ */ from_html(`<div><div class="flex items-center justify-between text-[9px] font-extrabold tracking-widest text-slate-400 uppercase"><span>Category Status</span> <!></div> <div class="mt-1.5 text-[12px] text-slate-200"></div> <!> <!> <!></div>`);
var root$6 = /* @__PURE__ */ from_html(`<div class="group/tbar absolute bottom-0 left-0 z-[15] h-[3px] cursor-help overflow-visible transition-[height] duration-150 ease-out hover:z-50 hover:h-[5.5px]"><figure class="ynab-new-budget-bar-v2 is-visuals-refresh h-full" role="group"></figure> <!></div>`);
function GoalProgressBar($$anchor, $$props) {
	push($$props, true);
	const effectiveGoalType = /* @__PURE__ */ user_derived(() => $$props.isSnoozed ? "NONE" : $$props.tStatus.goal_type);
	const shouldShowTooltip = /* @__PURE__ */ user_derived(() => get(effectiveGoalType) !== "NONE" || Math.abs($$props.budget.activity) > .005);
	function getGoalDescriptionTexts() {
		const goalType = $$props.category?.goal_type ?? $$props.tStatus.goal_type;
		const targetVal = $$props.category?.goal_target ?? $$props.tStatus.goal_target;
		const needsWhole = $$props.category?.goal_needs_whole_amount ?? $$props.tStatus.goal_needs_whole_amount ?? false;
		const cadence = $$props.category?.goal_cadence ?? 1;
		const frequency = $$props.category?.goal_cadence_frequency ?? 1;
		const targetMonth = $$props.category?.goal_target_month ?? $$props.tStatus.goal_target_month;
		const dayOfWeek = $$props.category?.goal_day ?? $$props.tStatus.goal_day;
		const catType = $$props.category?.type;
		const formattedAmount = `<span class="font-bold text-slate-200">${formatCurrencyWithSymbol(targetVal)}</span>`;
		let behavior = "";
		let byDate = "";
		if (catType === "creditCardPayment") {
			if (goalType === "TBD" && targetMonth) {
				behavior = "Pay off balance";
				byDate = `by ${formatMonthHeader(targetMonth)}`;
			} else {
				behavior = `Pay ${formattedAmount} monthly`;
				byDate = "Credit Card Payoff";
			}
			return {
				behavior,
				byDate
			};
		}
		if (goalType === "TB") {
			behavior = `Have a balance of ${formattedAmount}`;
			byDate = "Target Balance";
			return {
				behavior,
				byDate
			};
		}
		if (goalType === "TBD") {
			behavior = `Have a balance of ${formattedAmount}`;
			byDate = targetMonth ? `by ${formatMonthHeader(targetMonth)}` : "Target Balance";
			return {
				behavior,
				byDate
			};
		}
		const action = needsWhole ? "Set aside another" : "Refill up to";
		if (cadence === 2) {
			const dayName = dayOfWeek !== null && dayOfWeek !== void 0 && dayOfWeek >= 0 && dayOfWeek <= 6 ? [
				"Sunday",
				"Monday",
				"Tuesday",
				"Wednesday",
				"Thursday",
				"Friday",
				"Saturday"
			][dayOfWeek] : "";
			behavior = `${action} ${formattedAmount} ${frequency > 1 ? `every ${frequency} weeks` : "weekly"}`;
			byDate = dayName ? `every ${dayName}s` : "";
		} else if (cadence === 1) {
			behavior = `${action} ${formattedAmount} ${frequency > 1 ? `every ${frequency} months` : "each month"}`;
			byDate = `by the ${getOrdinal(dayOfWeek !== null && dayOfWeek !== void 0 && dayOfWeek > 0 ? dayOfWeek : 1)} of the month`;
		} else if (cadence === 12) {
			behavior = `${action} ${formattedAmount} ${frequency > 1 ? `every ${frequency} years` : "yearly"}`;
			byDate = targetMonth ? `by the end of ${formatMonthHeader(targetMonth)}` : "";
		} else if (cadence === 13) {
			behavior = `${action} ${formattedAmount} ${frequency > 1 ? `every ${frequency} years` : "every year"}`;
			byDate = "";
		} else {
			behavior = `${action} ${formattedAmount} every ${cadence} ${cadence === 1 ? "month" : "months"}`;
			byDate = targetMonth ? `by the end of ${formatMonthHeader(targetMonth)}` : "";
		}
		return {
			behavior,
			byDate
		};
	}
	/**
	* Computes the YNAB-native multi-section bar layout.
	*
	* YNAB bar anatomy:
	*   - Sections represent money "buckets": rollover (prev balance) + current month's target
	*   - Section widths: proportional to pool = prev + max(budgeted, target)
	*   - Segments within each section: spending (darker) then remaining (bright)
	*   - Colors: is-fully-funded (green), is-fully-funded-spending (slate), is-partially-funded (amber)
	*
	* Balance-based targets (TB, TBD, NEED-refill):
	*   - Whole bar = target; section flex = min(100, (balance+spending)/target * 100)
	*   - Segments reflect proportions of (spending, balance) within that section
	*/
	function getOrdinal(day) {
		const s = [
			"th",
			"st",
			"nd",
			"rd"
		];
		const v = day % 100;
		return day + (s[(v - 20) % 10] || s[v] || s[0]);
	}
	function getGoalStatusHTML() {
		const { goal_target, isMet, needsMore } = $$props.tStatus;
		const { budgeted, activity, balance } = $$props.budget;
		const spending = Math.max(0, -activity);
		const target = goal_target;
		const isOverspent = balance < -.005;
		const isFullySpent = Math.abs(balance) <= .005 && spending > .005;
		if (get(effectiveGoalType) === "NONE") {
			if (isOverspent) {
				const fundedAmount = Math.max(0, balance + spending);
				return `<span class="highlighted-message-part">Overspent</span>. ${formatCurrencyWithSymbol(spending)} of ${formatCurrencyWithSymbol(fundedAmount)}`;
			}
			if (isFullySpent) return `<span class="highlighted-message-part">Fully Spent</span>`;
			if (spending > .005) return `Spent ${formatCurrencyWithSymbol(spending)} of ${formatCurrencyWithSymbol(balance + spending)}`;
			return "";
		}
		if (isOverspent) {
			const fundedAmount = Math.max(0, balance + spending);
			return `<span class="highlighted-message-part">Overspent</span>. ${formatCurrencyWithSymbol(spending)} of ${formatCurrencyWithSymbol(fundedAmount)}`;
		}
		if (isFullySpent) return `<span class="highlighted-message-part">Fully Spent</span>`;
		if (isMet || needsMore <= .005) if (spending > .005) return `<span class="highlighted-message-part">${$$props.tStatus.isFutureGoal ? "On Track" : "Funded"}</span>. Spent ${formatCurrencyWithSymbol(spending)} of ${formatCurrencyWithSymbol(balance + spending)}`;
		else return `<span class="highlighted-message-part">${$$props.tStatus.isFutureGoal ? "On Track" : "Funded"}</span>`;
		if (spending > .005) if (get(effectiveGoalType) === "NEED") return `Spent ${formatCurrencyWithSymbol(spending)} of ${formatCurrencyWithSymbol(target)}`;
		else return `Spent ${formatCurrencyWithSymbol(spending)} of ${formatCurrencyWithSymbol(balance + spending)}`;
		let dueDateText = "this month";
		if ($$props.tStatus.goal_target_month) dueDateText = `by ${formatMonthHeader($$props.tStatus.goal_target_month)}`;
		else if ($$props.tStatus.goal_day) dueDateText = `by the ${getOrdinal($$props.tStatus.goal_day)}`;
		return `<span class="highlighted-message-part">${formatCurrencyWithSymbol(needsMore)}</span> more needed ${dueDateText}`;
	}
	function getNeededSubHTML() {
		const { needsMore } = $$props.tStatus;
		let dueDateText = "this month";
		if ($$props.tStatus.goal_target_month) dueDateText = `by ${formatMonthHeader($$props.tStatus.goal_target_month)}`;
		else if ($$props.tStatus.goal_day) dueDateText = `by the ${getOrdinal($$props.tStatus.goal_day)}`;
		return `<span class="highlighted-message-part">${formatCurrencyWithSymbol(needsMore)}</span> more needed ${dueDateText}`;
	}
	function computeSections() {
		const { goal_type, goal_target, isMet, goal_needs_whole_amount } = $$props.tStatus;
		const { budgeted, activity, balance } = $$props.budget;
		if (!goal_type || goal_type !== "NONE" && (!goal_target || goal_target <= 0)) return [{
			flex: 100,
			segments: []
		}];
		if ($$props.isSnoozed) return [{
			flex: 100,
			segments: [{
				cls: "is-fully-funded",
				width: 100
			}]
		}];
		const target = goal_target;
		const spending = Math.max(0, -activity);
		const isOverspent = balance < -.005;
		const color = isMet ? "is-fully-funded" : "is-partially-funded";
		const spentColor = isMet ? "is-fully-funded-spending" : "is-partially-funded-spending";
		if (goal_type === "NONE") {
			if (isOverspent) {
				const overspentAmount = Math.abs(balance);
				const fundedAmount = Math.max(0, balance + spending);
				const segs = [];
				if (fundedAmount > .005) segs.push({
					cls: "is-fully-funded-spending",
					width: fundedAmount / spending * 100
				});
				if (overspentAmount > .005) segs.push({
					cls: "is-overspent",
					width: overspentAmount / spending * 100
				});
				return [{
					flex: 100,
					segments: segs
				}];
			}
			const total = balance + spending;
			if (total <= .005) return [{
				flex: 100,
				segments: []
			}];
			const segs = [];
			if (spending > .005) segs.push({
				cls: "is-fully-funded-spending",
				width: spending / total * 100
			});
			if (balance > .005) segs.push({
				cls: "is-fully-funded",
				width: balance / total * 100
			});
			return [{
				flex: 100,
				segments: segs
			}];
		}
		if (isOverspent) {
			const overspentAmount = Math.abs(balance);
			const fundedAmount = Math.max(0, balance + spending);
			const prev = Math.max(0, fundedAmount - budgeted);
			if (goal_type === "TB" || goal_type === "NEED" && goal_needs_whole_amount === false && !$$props.tStatus.goal_target_month) {
				const pool = Math.max(target, spending);
				const sectionFlex = pool > 0 ? Math.min(100, spending / pool * 100) : 100;
				const segs = [];
				if (fundedAmount > .005) segs.push({
					cls: spentColor,
					width: fundedAmount / spending * 100
				});
				if (overspentAmount > .005) segs.push({
					cls: "is-overspent",
					width: overspentAmount / spending * 100
				});
				return [{
					flex: sectionFlex,
					segments: segs
				}];
			}
			if (prev > .005) {
				const spendFromCurrent = Math.max(0, spending - Math.min(spending, prev));
				const spendFromCurrentFunded = Math.min(spendFromCurrent, budgeted);
				const spendFromCurrentOverspent = Math.max(0, spendFromCurrent - spendFromCurrentFunded);
				const section2Size = Math.max(target, budgeted + spendFromCurrentOverspent);
				const pool = prev + section2Size;
				const flex1 = prev / pool * 100;
				const flex2 = section2Size / pool * 100;
				const segs1 = [{
					cls: spentColor,
					width: 100
				}];
				const segs2 = [];
				if (spendFromCurrentFunded > .005) segs2.push({
					cls: spentColor,
					width: spendFromCurrentFunded / section2Size * 100
				});
				if (spendFromCurrentOverspent > .005) segs2.push({
					cls: "is-overspent",
					width: spendFromCurrentOverspent / section2Size * 100
				});
				return [{
					flex: flex1,
					segments: segs1
				}, {
					flex: flex2,
					segments: segs2
				}];
			} else {
				const sectionSize = Math.max(target, spending);
				const segs = [];
				if (fundedAmount > .005) segs.push({
					cls: spentColor,
					width: fundedAmount / sectionSize * 100
				});
				if (overspentAmount > .005) segs.push({
					cls: "is-overspent",
					width: overspentAmount / sectionSize * 100
				});
				return [{
					flex: 100,
					segments: segs
				}];
			}
		}
		const prev = Math.max(0, balance - budgeted - activity);
		const creationBal = $$props.tStatus.creationBalance ?? 0;
		if ($$props.tStatus.isBalanceGoal ?? (goal_type === "TB" || goal_type === "TBD")) if (creationBal > .005) {
			const pool = creationBal + target;
			const flex1 = creationBal / pool * 100;
			const flex2 = target / pool * 100;
			const savedAboveCreation = Math.max(0, balance - creationBal);
			const fill2 = Math.min(100, savedAboveCreation / target * 100);
			return [{
				flex: flex1,
				segments: [{
					cls: color,
					width: 100
				}]
			}, {
				flex: flex2,
				segments: fill2 > .005 ? [{
					cls: color,
					width: fill2
				}] : []
			}];
		} else return [{
			flex: 100,
			segments: $$props.tStatus.percent > .005 ? [{
				cls: color,
				width: $$props.tStatus.percent
			}] : []
		}];
		if (prev > .005) {
			const pool = prev + target;
			const flex1 = prev / pool * 100;
			const flex2 = target / pool * 100;
			const spendFromPrev = Math.min(spending, prev);
			const spendFromCurrent = Math.max(0, spending - spendFromPrev);
			const segs1 = [];
			if (spendFromPrev > .005) segs1.push({
				cls: spentColor,
				width: spendFromPrev / prev * 100
			});
			const remainPrev = prev - spendFromPrev;
			if (remainPrev > .005) segs1.push({
				cls: color,
				width: remainPrev / prev * 100
			});
			if (segs1.length === 0) segs1.push({
				cls: color,
				width: 100
			});
			const segs2 = [];
			if (spendFromCurrent > .005) segs2.push({
				cls: spentColor,
				width: spendFromCurrent / target * 100
			});
			const remainCurrent = isMet ? Math.max(0, target - spendFromCurrent) : Math.max(0, budgeted - spendFromCurrent);
			if (remainCurrent > .005) segs2.push({
				cls: color,
				width: remainCurrent / target * 100
			});
			return [{
				flex: flex1,
				segments: segs1
			}, {
				flex: flex2,
				segments: segs2
			}];
		} else {
			const segs = [];
			if (spending > .005) segs.push({
				cls: spentColor,
				width: spending / target * 100
			});
			const remaining = isMet ? Math.max(0, target - spending) : Math.max(0, budgeted - spending);
			if (remaining > .005) segs.push({
				cls: color,
				width: remaining / target * 100
			});
			else if (segs.length === 0 && budgeted > .005) segs.push({
				cls: spentColor,
				width: budgeted / target * 100
			});
			return [{
				flex: 100,
				segments: segs
			}];
		}
	}
	let sections = /* @__PURE__ */ user_derived(computeSections);
	let opensDown = /* @__PURE__ */ state(false);
	let barElement = /* @__PURE__ */ state(null);
	function handleMouseEnter() {
		if (!get(barElement)) return;
		const rect = get(barElement).getBoundingClientRect();
		const thead = get(barElement).closest("table")?.querySelector("thead");
		const topBoundary = thead ? thead.getBoundingClientRect().bottom : 0;
		const spaceAbove = rect.top - topBoundary;
		const spaceBelow = window.innerHeight - rect.bottom;
		set(opensDown, spaceAbove < 160 && spaceBelow > spaceAbove, true);
	}
	var div = root$6();
	var figure = child(div);
	each(figure, 21, () => get(sections), index, ($$anchor, section) => {
		var div_1 = root_1$6();
		each(div_1, 23, () => get(section).segments, (seg, segIdx) => seg.cls + "_" + segIdx, ($$anchor, seg) => {
			var div_2 = root_2$5();
			template_effect(() => {
				set_class(div_2, 1, `ynab-new-budget-bar-v2-segment ${get(seg).cls ?? ""}`);
				set_style(div_2, `width: ${get(seg).width ?? ""}%;`);
			});
			append($$anchor, div_2);
		});
		reset(div_1);
		template_effect(() => set_style(div_1, `flex-basis: ${get(section).flex ?? ""}%;`));
		append($$anchor, div_1);
	});
	reset(figure);
	var node = sibling(figure, 2);
	var consequent_5 = ($$anchor) => {
		var div_3 = root_3$5();
		var div_4 = child(div_3);
		var node_1 = sibling(child(div_4), 2);
		var consequent = ($$anchor) => {
			var span = root_4$4();
			var text = child(span);
			reset(span);
			template_effect(() => {
				set_class(span, 1, `${$$props.tStatus.isOnTrack ?? $$props.tStatus.isMet ? "bg-emerald-500/10 text-emerald-400" : "bg-amber-500/10 text-amber-400"} rounded px-1.5 py-0.5 font-extrabold`);
				set_text(text, `${$$props.tStatus.percent ?? ""}%`);
			});
			append($$anchor, span);
		};
		if_block(node_1, ($$render) => {
			if (get(effectiveGoalType) !== "NONE") $$render(consequent);
		});
		reset(div_4);
		var div_5 = sibling(div_4, 2);
		html(div_5, getGoalStatusHTML, true);
		reset(div_5);
		var node_2 = sibling(div_5, 2);
		var consequent_1 = ($$anchor) => {
			var div_6 = root_5$2();
			html(div_6, getNeededSubHTML, true);
			reset(div_6);
			append($$anchor, div_6);
		};
		var d = /* @__PURE__ */ user_derived(() => Math.max(0, -$$props.budget.activity) > .005 && $$props.tStatus.needsMore > .005);
		if_block(node_2, ($$render) => {
			if (get(d)) $$render(consequent_1);
		});
		var node_3 = sibling(node_2, 2);
		var consequent_3 = ($$anchor) => {
			const desc = /* @__PURE__ */ user_derived(getGoalDescriptionTexts);
			var div_7 = root_6$3();
			var div_8 = child(div_7);
			html(div_8, () => get(desc).behavior, true);
			reset(div_8);
			var node_4 = sibling(div_8, 2);
			var consequent_2 = ($$anchor) => {
				var div_9 = root_7$3();
				var text_1 = child(div_9, true);
				reset(div_9);
				template_effect(() => set_text(text_1, get(desc).byDate));
				append($$anchor, div_9);
			};
			if_block(node_4, ($$render) => {
				if (get(desc).byDate) $$render(consequent_2);
			});
			reset(div_7);
			append($$anchor, div_7);
		};
		if_block(node_3, ($$render) => {
			if (get(effectiveGoalType) !== "NONE") $$render(consequent_3);
		});
		var node_5 = sibling(node_3, 2);
		var consequent_4 = ($$anchor) => {
			var fragment = root_8$3();
			next(2);
			append($$anchor, fragment);
		};
		var alternate = ($$anchor) => {
			var fragment_1 = root_9$3();
			next(2);
			append($$anchor, fragment_1);
		};
		if_block(node_5, ($$render) => {
			if (get(opensDown)) $$render(consequent_4);
			else $$render(alternate, -1);
		});
		reset(div_3);
		template_effect(() => set_class(div_3, 1, `pointer-events-none absolute left-1/2 z-[500] w-60 -translate-x-1/2 scale-95 rounded-2xl border border-slate-800/80 bg-ynab-bg-popover/95 p-3 text-left font-sans leading-normal opacity-0 shadow-2xl backdrop-blur-md transition-all duration-200 ease-out select-none group-hover/tbar:scale-100 group-hover/tbar:opacity-100 ${get(opensDown) ? "top-full mt-2.5" : "bottom-full mb-2.5"}`));
		append($$anchor, div_3);
	};
	if_block(node, ($$render) => {
		if (get(shouldShowTooltip)) $$render(consequent_5);
	});
	reset(div);
	bind_this(div, ($$value) => set(barElement, $$value), () => get(barElement));
	template_effect(() => set_style(div, `width: ${$$props.width ?? ""}px;`));
	event("mouseenter", div, handleMouseEnter);
	append($$anchor, div);
	pop();
}
//#endregion
//#region src/lib/components/BudgetCell.svelte
var root_1$5 = /* @__PURE__ */ from_html(`<div class="flex h-[13px] w-[13px] items-center justify-center"><!></div>`);
var root_2$4 = /* @__PURE__ */ from_html(`<button class="ynab-checkbox ynab-checkbox-button" role="checkbox" type="button" title="Select category"><svg width="13" height="13"><use href="#icon_sprite_check"></use></svg></button>`);
var root_3$4 = /* @__PURE__ */ from_html(`<div class="animate-in fade-in slide-in-from-bottom-2 pointer-events-auto absolute bottom-full left-1/2 z-30 mb-3.5 flex w-64 -translate-x-1/2 flex-col space-y-2 rounded-xl p-4 font-sans shadow-[0_10px_25px_-5px_rgba(0,0,0,0.1),0_8px_10px_-6px_rgba(0,0,0,0.1)] transition-all duration-150 select-none" style="background-color: var(--backgroundPrimary, #ffffff); border: 1px solid var(--ynab-separator-standard, #e2e8f0); color: var(--labelPrimary, #0f172a);"><div class="flex items-center justify-between"><span class="text-[9px] font-extrabold tracking-wider uppercase" style="color: var(--labelTertiary, #94a3b8);">Calculator</span></div> <div class="max-w-full truncate py-0.5 text-left font-mono text-xs" style="color: var(--labelSecondary, #475569);"> </div> <div class="flex items-center justify-between pt-2" style="border-top: 1px solid var(--ynab-separator-standard, #e2e8f0);"><span class="text-xs font-semibold" style="color: var(--labelTertiary, #94a3b8);">=</span> <span class="font-mono text-sm font-bold" style="color: var(--labelPrimary, #0f172a);"> </span></div> <div class="flex justify-end gap-2 pt-2" style="border-top: 1px solid var(--ynab-separator-standard, #e2e8f0); pointer-events: auto;"><button type="button" class="ynab-button secondary cursor-pointer">Cancel</button> <button type="button" class="ynab-button primary cursor-pointer">Save</button></div> <div class="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent" style="border-top-color: var(--backgroundPrimary, #ffffff);"></div> <div class="absolute top-full left-1/2 -z-10 mt-[1px] -translate-x-1/2 border-4 border-transparent" style="border-top-color: var(--ynab-separator-standard, #e2e8f0);"></div></div>`);
var root$5 = /* @__PURE__ */ from_html(`<td><div class="flex w-full min-w-[110px] items-center"><div class="budget-table-cell-checkbox mr-1.5 flex-shrink-0"><!></div> <div class="budget-table-cell-budgeted flex-1"><div><div class="input-wrapper relative w-full rounded border border-transparent hover:border-[color:var(--inputBorderActive)]"><input type="text" placeholder="0.00"/> <button type="button" tabindex="-1"> <bdi>$</bdi> </button></div> <!></div></div> <!></div></td>`);
function BudgetCell($$anchor, $$props) {
	push($$props, true);
	let disabled = prop($$props, "disabled", 3, false), activeEditingCell = prop($$props, "activeEditingCell", 15);
	let inputElement;
	let isEditingThis = /* @__PURE__ */ user_derived(() => activeEditingCell()?.categoryId === $$props.categoryId && activeEditingCell()?.month === $$props.month);
	let isSelected = /* @__PURE__ */ user_derived(() => $$props.selectedMonth === $$props.month && $$props.selectedCategoryIds.has($$props.categoryId));
	let displayVal = /* @__PURE__ */ user_derived(() => get(optimisticValue) !== null ? parseFloat(get(optimisticValue)) || 0 : $$props.budgeted);
	let calcVal = /* @__PURE__ */ user_derived(() => $$props.liveCalculationResult !== null ? $$props.liveCalculationResult : parseFloat($$props.currentExpression) || $$props.budgeted);
	let optimisticValue = /* @__PURE__ */ state(null);
	let lastBudgeted = /* @__PURE__ */ state(0);
	let isCancelling = false;
	user_effect(() => {
		if ($$props.budgeted !== get(lastBudgeted)) {
			set(optimisticValue, null);
			set(lastBudgeted, $$props.budgeted, true);
		}
	});
	var td = root$5();
	var div = child(td);
	var div_1 = child(div);
	var node = child(div_1);
	var consequent = ($$anchor) => {
		var div_2 = root_1$5();
		Lock(child(div_2), {
			class: "h-3 w-3 text-[color:var(--labelTertiary)]",
			title: "This category is managed at the group level."
		});
		reset(div_2);
		append($$anchor, div_2);
	};
	var alternate = ($$anchor) => {
		var button = root_2$4();
		var svg = child(button);
		reset(button);
		template_effect(() => {
			set_attribute(button, "aria-checked", $$props.isCurrentlyChecked);
			set_class(svg, 0, `ynab-new-icon ynab-checkbox-button-square ${$$props.isCurrentlyChecked ? "is-checked" : ""}`);
		});
		delegated("click", button, (e) => {
			e.stopPropagation();
			$$props.onSelectCell(!$$props.isCurrentlyChecked);
		});
		append($$anchor, button);
	};
	if_block(node, ($$render) => {
		if (disabled()) $$render(consequent);
		else $$render(alternate, -1);
	});
	reset(div_1);
	var div_3 = sibling(div_1, 2);
	var div_4 = child(div_3);
	var div_5 = child(div_4);
	var input = child(div_5);
	remove_input_defaults(input);
	bind_this(input, ($$value) => inputElement = $$value, () => inputElement);
	var button_1 = sibling(input, 2);
	var text = child(button_1, true);
	var text_1 = sibling(text, 2, true);
	reset(button_1);
	reset(div_5);
	var node_2 = sibling(div_5, 2);
	var consequent_1 = ($$anchor) => {
		var div_6 = root_3$4();
		var div_7 = sibling(child(div_6), 2);
		var text_2 = child(div_7, true);
		reset(div_7);
		var div_8 = sibling(div_7, 2);
		var span = sibling(child(div_8), 2);
		var text_3 = child(span);
		reset(span);
		reset(div_8);
		var div_9 = sibling(div_8, 2);
		var button_2 = child(div_9);
		var button_3 = sibling(button_2, 2);
		reset(div_9);
		next(4);
		reset(div_6);
		template_effect(($0) => {
			set_text(text_2, $$props.currentExpression || "0");
			set_text(text_3, `${get(calcVal) < 0 ? "-" : ""}$${$0 ?? ""}`);
		}, [() => formatCurrency(Math.abs(get(calcVal)))]);
		delegated("mousedown", button_2, () => {
			isCancelling = true;
		});
		delegated("click", button_2, (e) => {
			e.stopPropagation();
			e.preventDefault();
			inputElement.value = $$props.budgeted.toFixed(2);
			activeEditingCell(null);
			isCancelling = false;
		});
		delegated("click", button_3, (e) => {
			e.stopPropagation();
			e.preventDefault();
			inputElement.blur();
		});
		append($$anchor, div_6);
	};
	if_block(node_2, ($$render) => {
		if ($$props.isMathModeActive && get(isEditingThis)) $$render(consequent_1);
	});
	reset(div_4);
	reset(div_3);
	snippet(sibling(div_3, 2), () => $$props.children ?? noop);
	reset(div);
	reset(td);
	template_effect(($0, $1, $2) => {
		set_class(td, 1, `group/cell relative px-1.5 py-1.5 align-middle ${(get(isSelected) ? "bg-indigo-550/[0.04]" : $$props.bgClass) ?? ""} ${$$props.hoverClass ?? ""} border-standard-b cursor-pointer transition-colors duration-200 ease-out has-[.group\\/tbar:hover]:z-50`);
		set_class(div_4, 1, `ynab-new-currency-input w-full ${disabled() ? "is-disabled" : ""}`);
		set_value(input, $0);
		set_attribute(input, "data-category-id", $$props.categoryId);
		set_attribute(input, "data-month", $$props.month);
		input.disabled = disabled();
		set_class(input, 1, `ember-text-field ember-view h-full w-full ${get(isEditingThis) ? "is-editing" : ""}`);
		set_attribute(input, "title", disabled() ? "This category is managed at the group level." : void 0);
		set_style(input, `text-align: right !important; padding-right: 8px !important; padding-left: 8px !important; ${!get(isEditingThis) ? "opacity: 0; display: block;" : "opacity: 1; display: block;"}`);
		set_style(button_1, `text-align: right !important; padding-right: 8px !important; padding-left: 8px !important; ${get(isEditingThis) ? "display: none !important; pointer-events: none !important;" : "pointer-events: none;"}`);
		set_class(button_1, 1, `ynab-multimonth-display-val user-data currency tabular-nums ${$1 ?? ""} absolute inset-0 h-full w-full border-none bg-transparent select-none`);
		set_text(text, get(displayVal) < 0 ? "-" : "");
		set_text(text_1, $2);
	}, [
		() => get(isEditingThis) ? $$props.currentExpression : get(optimisticValue) !== null ? get(optimisticValue) : $$props.budgeted.toString(),
		() => (get(optimisticValue) !== null ? parseFloat(get(optimisticValue)) || 0 : $$props.budgeted) === 0 ? "zero" : (get(optimisticValue) !== null ? parseFloat(get(optimisticValue)) || 0 : $$props.budgeted) < 0 ? "negative" : "",
		() => formatCurrency(Math.abs(get(displayVal)))
	]);
	delegated("click", td, function(...$$args) {
		$$props.onSelectCellRowClick?.apply(this, $$args);
	});
	event("focus", input, function(...$$args) {
		$$props.onFocus?.apply(this, $$args);
	});
	delegated("input", input, (e) => {
		let val = e.currentTarget.value.replace(/[^0-9.+\-*/() ]/g, "");
		$$props.onInput(val);
		e.currentTarget.value = val;
	});
	event("blur", input, (e) => {
		if (isCancelling) {
			e.currentTarget.value = $$props.budgeted.toFixed(2);
			activeEditingCell(null);
			isCancelling = false;
			return;
		}
		let val = e.currentTarget.value.replace(/[^0-9.+\-*/() ]/g, "").trim();
		const calculated = evaluateMathExpression(val);
		if (calculated !== null && !isNaN(calculated)) {
			const formatted = calculated.toFixed(2);
			set(optimisticValue, formatted, true);
			e.currentTarget.value = formatted;
		} else set(optimisticValue, val, true);
		$$props.onBlur(e);
	});
	delegated("keydown", input, function(...$$args) {
		$$props.onKeyDown?.apply(this, $$args);
	});
	append($$anchor, td);
	pop();
}
delegate([
	"click",
	"input",
	"keydown",
	"mousedown"
]);
//#endregion
//#region src/lib/components/RecentMovesModal.svelte
var root_1$4 = /* @__PURE__ */ from_html(`<option> </option>`);
var root_2$3 = /* @__PURE__ */ from_html(`<div class="flex flex-col items-center justify-center gap-2 py-12 text-slate-400"><div class="h-5 w-5 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent"></div> <div class="text-xs">Loading budget movements...</div></div>`);
var root_3$3 = /* @__PURE__ */ from_html(`<div class="p-4 py-12 text-center text-xs text-red-400"> </div>`);
var root_4$3 = /* @__PURE__ */ from_html(`<div class="py-16 text-center text-xs text-slate-500">No recent money movements found matching filters.</div>`);
var root_7$2 = /* @__PURE__ */ from_html(`<div class="recent-moves-date-label"> </div>`);
var root_9$2 = /* @__PURE__ */ from_html(` <strong> </strong> <br/> <span class="money-movement-direction-label">to</span> <button class="recent-moves-category-button toCategoryButton" type="button"><span class="category-label-name"> </span> <span class="category-label-month"> </span></button>`, 1);
var root_10$1 = /* @__PURE__ */ from_html(` <strong> </strong> <br/> <span class="money-movement-direction-label">from</span> <button class="recent-moves-category-button fromCategoryButton" type="button"><span class="category-label-name"> </span> <span class="category-label-month"> </span></button> <span class="money-movement-direction-label">to</span> <button class="recent-moves-category-button toCategoryButton" type="button"><span class="category-label-name"> </span> <span class="category-label-month"> </span></button>`, 1);
var root_11$1 = /* @__PURE__ */ from_html(`<button class="recent-moves-revert-button ghost-button primary cursor-pointer" type="button" style="font-size: 10px; font-weight: 500; padding: 2px 6px; margin-right: 4px; border: 1px solid var(--separatorStrong, #cbd5e1); border-radius: 4px; line-height: 1.2;">Revert</button>`);
var root_8$2 = /* @__PURE__ */ from_html(`<div class="refreshed-recent-moves-row-wrapper"><div class="recent-moves-row-icon"><svg class="ynab-new-icon" width="16" height="16"><use href="#icon_sprite_plus_circle_fill"></use></svg></div> <div class="recent-moves-row-content"><!></div> <div class="recent-moves-row-avatar flex items-center gap-2"><!> <span class="family-member-avatar avatar-one family-member-avatar-small" role="presentation"><span class="family-member-avatar-initial avatar-text-manager"> </span></span></div></div>`);
var root_6$2 = /* @__PURE__ */ from_html(`<div class="recent-moves-day-section-refreshed"><div class="recent-moves-date-wrapper"><div class="recent-moves-date"> </div> <!></div> <div class="flex flex-col"></div></div>`);
var root$4 = /* @__PURE__ */ from_html(`<div class="custom-modal-overlay svelte-1o7kzb4" role="presentation"><div class="custom-modal svelte-1o7kzb4" role="dialog" aria-modal="true" tabindex="-1"><div class="modal-content"><div class="recent-moves-refreshed"><div class="recent-moves-header"><div><h2>Recent Moves</h2> <div class="recent-moves-member-filter-wrapper"><select name="recent-moves-member-filter" class="recent-moves-member-filter ghost-button primary"><option>Everyone</option><!></select> <svg class="ynab-new-icon recent-moves-member-filter-icon" width="8" height="8"><use href="#icon_sprite_caret_down"></use></svg></div></div> <div class="segmented-control textOnlyOption refreshed-recent-moves-filter-options" role="tablist" tabindex="0"><button role="tab" tabindex="-1" type="button">All</button> <button role="tab" tabindex="-1" type="button">Moved</button> <button role="tab" tabindex="-1" type="button">Assigned</button></div></div> <div id="js-recent-moves-day-sections"><!></div></div></div></div></div>`);
function RecentMovesModal($$anchor, $$props) {
	push($$props, true);
	let loading = /* @__PURE__ */ state(true);
	let error = /* @__PURE__ */ state("");
	let rawMovements = /* @__PURE__ */ state(proxy([]));
	let rawGroups = /* @__PURE__ */ state(proxy([]));
	let membersMap = /* @__PURE__ */ state(proxy({}));
	let categoryNameMap = /* @__PURE__ */ state(proxy({}));
	let selectedMemberId = /* @__PURE__ */ state("");
	let activeFilter = /* @__PURE__ */ state("all");
	let activeUserId = /* @__PURE__ */ state("");
	let modalStyle = /* @__PURE__ */ state("display: none;");
	function calculatePosition() {
		const rootEl = document.querySelector(".ynab-advanced-plan-root");
		const btn = document.querySelector(".recent-moves-button") || document.querySelector("#js-recent-moves-title")?.closest("button") || document.querySelector("button.budget-toolbar-open-recent-moves");
		if (rootEl && btn) {
			const rootRect = rootEl.getBoundingClientRect();
			const rect = btn.getBoundingClientRect();
			const modalWidth = 460;
			const top = rect.bottom - rootRect.top + 8;
			let left = rect.right - rootRect.left - modalWidth;
			if (left < 10) left = 10;
			set(modalStyle, `position: absolute; top: ${top}px; left: ${left}px; margin: 0;`);
		} else set(modalStyle, `position: absolute; top: 20%; left: 50%; transform: translate(-50%, 0); margin: 0;`);
	}
	async function loadCategoryNames() {
		try {
			const cats = await db.categories.toArray();
			const maps = {};
			cats.forEach((c) => {
				maps[c.category_id] = c.name;
			});
			set(categoryNameMap, maps, true);
		} catch (e) {
			console.error("[RecentMovesModal] Error loading category names:", e);
		}
	}
	onMount(async () => {
		await loadCategoryNames();
		calculatePosition();
		const handleResize = () => calculatePosition();
		window.addEventListener("resize", handleResize);
		window.addEventListener("scroll", handleResize, { passive: true });
		try {
			set(loading, true);
			const payload = await emberSync.fetchRecentMoves();
			if (payload.error) set(error, payload.error, true);
			else {
				set(rawMovements, payload.movements || [], true);
				set(rawGroups, payload.groups || [], true);
				set(membersMap, payload.members || {}, true);
				set(activeUserId, payload.activeUserId || "", true);
			}
		} catch (e) {
			set(error, e.message || "Failed to fetch movements", true);
		} finally {
			set(loading, false);
			setTimeout(calculatePosition, 50);
		}
		return () => {
			window.removeEventListener("resize", handleResize);
			window.removeEventListener("scroll", handleResize);
		};
	});
	function formatCurrency(amountMilliunits) {
		const val = amountMilliunits / 1e3;
		return `${val < 0 ? "-" : ""}$${Math.abs(val).toFixed(2)}`;
	}
	function parseMcb(mcbId) {
		if (!mcbId) return null;
		const parts = mcbId.split("/");
		if (parts.length >= 3) {
			const monthPrefix = parts[1];
			const categoryId = parts[2];
			return {
				monthStr: `${monthPrefix}-01`,
				categoryId,
				monthLabel: formatMonthLabel(monthPrefix)
			};
		}
		return null;
	}
	function formatMonthLabel(monthPrefix) {
		const [year, month] = monthPrefix.split("-");
		return new Date(parseInt(year), parseInt(month) - 1, 1).toLocaleDateString("en-US", {
			month: "short",
			year: "numeric"
		});
	}
	function formatDateHeader(dateStr) {
		return (/* @__PURE__ */ new Date(dateStr + "T00:00:00")).toLocaleDateString("en-US", {
			month: "short",
			day: "2-digit",
			year: "numeric"
		});
	}
	function getDateSublabel(dateStr) {
		const today = /* @__PURE__ */ new Date();
		today.setHours(0, 0, 0, 0);
		const moveDate = /* @__PURE__ */ new Date(dateStr + "T00:00:00");
		moveDate.setHours(0, 0, 0, 0);
		const diffTime = today.getTime() - moveDate.getTime();
		const diffDays = Math.round(diffTime / (1e3 * 60 * 60 * 24));
		if (diffDays === 0) return "Today";
		if (diffDays === 1) return "Yesterday";
		return `${diffDays} days ago`;
	}
	let processedMovements = /* @__PURE__ */ user_derived(() => {
		return get(rawMovements).map((m) => {
			const toDetails = parseMcb(m.toMonthlySubcategoryBudgetId);
			const fromDetails = parseMcb(m.fromMonthlySubcategoryBudgetId);
			const dateVal = m.moveStartedAt || m.moveAcceptedAt || "2026-07-12";
			let dateStr = dateVal.slice(0, 10);
			if (dateVal.includes("T")) {
				const d = new Date(dateVal);
				dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
			}
			const member = get(membersMap)[m.performedByUserId];
			const userName = member ? member.name : "Everyone";
			const userInitial = member ? member.initial : userName.trim().charAt(0).toUpperCase();
			return {
				id: m.id || m.entityId,
				amount: m.amount || 0,
				userName,
				userInitial,
				source: m.source || "",
				type: m.type || "",
				dateStr,
				timestamp: new Date(dateVal).getTime(),
				toCategoryId: toDetails?.categoryId || "",
				toCategoryName: get(categoryNameMap)[toDetails?.categoryId || ""] || "Category",
				toMonth: toDetails?.monthStr || "",
				toMonthLabel: toDetails?.monthLabel || "",
				fromCategoryId: fromDetails?.categoryId || null,
				fromCategoryName: fromDetails?.categoryId ? get(categoryNameMap)[fromDetails.categoryId] : null,
				fromMonth: fromDetails?.monthStr || null,
				fromMonthLabel: fromDetails?.monthLabel || null,
				performedByUserId: m.performedByUserId
			};
		}).sort((a, b) => b.timestamp - a.timestamp);
	});
	let filteredMovements = /* @__PURE__ */ user_derived(() => {
		return get(processedMovements).filter((m) => {
			if (get(selectedMemberId) && m.performedByUserId !== get(selectedMemberId)) return false;
			if (get(activeFilter) === "moved" && m.fromCategoryId === null) return false;
			if (get(activeFilter) === "assigned" && m.fromCategoryId !== null) return false;
			return true;
		});
	});
	let groupedDays = /* @__PURE__ */ user_derived(() => {
		const groups = {};
		get(filteredMovements).forEach((m) => {
			if (!groups[m.dateStr]) groups[m.dateStr] = [];
			groups[m.dateStr].push(m);
		});
		return Object.keys(groups).sort((a, b) => b.localeCompare(a)).map((dateStr) => ({
			dateStr,
			displayDate: formatDateHeader(dateStr),
			dateLabel: getDateSublabel(dateStr),
			rows: groups[dateStr]
		}));
	});
	function handleCategoryClick(catId, monthStr) {
		$$props.onSelectCategory(catId, monthStr);
		$$props.onClose();
	}
	function isRevertible(row) {
		return row.performedByUserId === get(activeUserId) && row.timestamp >= $$props.sessionStartTime;
	}
	async function handleRevertClick(row) {
		try {
			if (row.fromCategoryId === null) {
				const targetBudgeted = ((await db.monthlyBudgets.where({
					category_id: row.toCategoryId,
					month: row.toMonth
				}).first())?.budgeted || 0) - row.amount / 1e3;
				await syncManager.updateBudget(row.toCategoryId, row.toMonth, targetBudgeted, row.toCategoryName);
			} else {
				const toBudgetRecord = await db.monthlyBudgets.where({
					category_id: row.toCategoryId,
					month: row.toMonth
				}).first();
				const fromBudgetRecord = await db.monthlyBudgets.where({
					category_id: row.fromCategoryId,
					month: row.fromMonth
				}).first();
				const currentToBudgeted = toBudgetRecord?.budgeted || 0;
				const currentFromBudgeted = fromBudgetRecord?.budgeted || 0;
				const targetToBudgeted = currentToBudgeted - row.amount / 1e3;
				const targetFromBudgeted = currentFromBudgeted + row.amount / 1e3;
				await syncManager.bulkUpdateBudgets([{
					categoryId: row.toCategoryId,
					month: row.toMonth,
					newBudgeted: targetToBudgeted,
					categoryName: row.toCategoryName
				}, {
					categoryId: row.fromCategoryId,
					month: row.fromMonth,
					newBudgeted: targetFromBudgeted,
					categoryName: row.fromCategoryName || "Category"
				}]);
			}
			$$props.onClose();
		} catch (e) {
			console.error("[RecentMovesModal] Error reverting money movement:", e);
		}
	}
	var div = root$4();
	var div_1 = child(div);
	var div_2 = child(div_1);
	var div_3 = child(div_2);
	var div_4 = child(div_3);
	var div_5 = child(div_4);
	var div_6 = sibling(child(div_5), 2);
	var select = child(div_6);
	var option = child(select);
	option.value = option.__value = "";
	each(sibling(option), 17, () => Object.entries(get(membersMap)), index, ($$anchor, $$item) => {
		var $$array = /* @__PURE__ */ user_derived(() => to_array(get($$item), 2));
		let id = () => get($$array)[0];
		let member = () => get($$array)[1];
		var option_1 = root_1$4();
		var text = child(option_1, true);
		reset(option_1);
		var option_1_value = {};
		template_effect(() => {
			set_text(text, member().name);
			if (option_1_value !== (option_1_value = id())) option_1.value = (option_1.__value = id()) ?? "";
		});
		append($$anchor, option_1);
	});
	reset(select);
	next(2);
	reset(div_6);
	reset(div_5);
	var div_7 = sibling(div_5, 2);
	var button = child(div_7);
	var button_1 = sibling(button, 2);
	var button_2 = sibling(button_1, 2);
	reset(div_7);
	reset(div_4);
	var div_8 = sibling(div_4, 2);
	var node_1 = child(div_8);
	var consequent = ($$anchor) => {
		append($$anchor, root_2$3());
	};
	var consequent_1 = ($$anchor) => {
		var div_10 = root_3$3();
		var text_1 = child(div_10, true);
		reset(div_10);
		template_effect(() => set_text(text_1, get(error)));
		append($$anchor, div_10);
	};
	var consequent_2 = ($$anchor) => {
		append($$anchor, root_4$3());
	};
	var alternate_1 = ($$anchor) => {
		var fragment = comment();
		each(first_child(fragment), 17, () => get(groupedDays), index, ($$anchor, day) => {
			var div_12 = root_6$2();
			var div_13 = child(div_12);
			var div_14 = child(div_13);
			var text_2 = child(div_14, true);
			reset(div_14);
			var node_3 = sibling(div_14, 2);
			var consequent_3 = ($$anchor) => {
				var div_15 = root_7$2();
				var text_3 = child(div_15, true);
				reset(div_15);
				template_effect(() => set_text(text_3, get(day).dateLabel));
				append($$anchor, div_15);
			};
			if_block(node_3, ($$render) => {
				if (get(day).dateLabel) $$render(consequent_3);
			});
			reset(div_13);
			var div_16 = sibling(div_13, 2);
			each(div_16, 23, () => get(day).rows, (row, idx) => row.id ? `${row.id}-${idx}` : idx, ($$anchor, row) => {
				var div_17 = root_8$2();
				var div_18 = sibling(child(div_17), 2);
				var node_4 = child(div_18);
				var consequent_4 = ($$anchor) => {
					var fragment_1 = root_9$2();
					var text_4 = first_child(fragment_1);
					var strong = sibling(text_4);
					var text_5 = child(strong, true);
					reset(strong);
					var button_3 = sibling(strong, 6);
					var span = child(button_3);
					var text_6 = child(span, true);
					reset(span);
					var span_1 = sibling(span, 2);
					var text_7 = child(span_1, true);
					reset(span_1);
					reset(button_3);
					template_effect(($0) => {
						set_text(text_4, `${get(row).userName ?? ""} assigned `);
						set_text(text_5, $0);
						set_text(text_6, get(row).toCategoryName);
						set_text(text_7, get(row).toMonthLabel);
					}, [() => formatCurrency(get(row).amount)]);
					delegated("click", button_3, () => handleCategoryClick(get(row).toCategoryId, get(row).toMonth));
					append($$anchor, fragment_1);
				};
				var alternate = ($$anchor) => {
					var fragment_2 = root_10$1();
					var text_8 = first_child(fragment_2);
					var strong_1 = sibling(text_8);
					var text_9 = child(strong_1, true);
					reset(strong_1);
					var button_4 = sibling(strong_1, 6);
					var span_2 = child(button_4);
					var text_10 = child(span_2, true);
					reset(span_2);
					var span_3 = sibling(span_2, 2);
					var text_11 = child(span_3, true);
					reset(span_3);
					reset(button_4);
					var button_5 = sibling(button_4, 4);
					var span_4 = child(button_5);
					var text_12 = child(span_4, true);
					reset(span_4);
					var span_5 = sibling(span_4, 2);
					var text_13 = child(span_5, true);
					reset(span_5);
					reset(button_5);
					template_effect(($0) => {
						set_text(text_8, `${get(row).userName ?? ""} moved `);
						set_text(text_9, $0);
						set_text(text_10, get(row).fromCategoryName);
						set_text(text_11, get(row).fromMonthLabel);
						set_text(text_12, get(row).toCategoryName);
						set_text(text_13, get(row).toMonthLabel);
					}, [() => formatCurrency(get(row).amount)]);
					delegated("click", button_4, () => handleCategoryClick(get(row).fromCategoryId || "", get(row).fromMonth || ""));
					delegated("click", button_5, () => handleCategoryClick(get(row).toCategoryId, get(row).toMonth));
					append($$anchor, fragment_2);
				};
				if_block(node_4, ($$render) => {
					if (get(row).fromCategoryId === null) $$render(consequent_4);
					else $$render(alternate, -1);
				});
				reset(div_18);
				var div_19 = sibling(div_18, 2);
				var node_5 = child(div_19);
				var consequent_5 = ($$anchor) => {
					var button_6 = root_11$1();
					delegated("click", button_6, (e) => {
						e.stopPropagation();
						handleRevertClick(get(row));
					});
					append($$anchor, button_6);
				};
				var d_1 = /* @__PURE__ */ user_derived(() => isRevertible(get(row)));
				if_block(node_5, ($$render) => {
					if (get(d_1)) $$render(consequent_5);
				});
				var span_6 = sibling(node_5, 2);
				var span_7 = child(span_6);
				var text_14 = child(span_7, true);
				reset(span_7);
				reset(span_6);
				reset(div_19);
				reset(div_17);
				template_effect(() => set_text(text_14, get(row).userInitial));
				append($$anchor, div_17);
			});
			reset(div_16);
			reset(div_12);
			template_effect(() => set_text(text_2, get(day).displayDate));
			append($$anchor, div_12);
		});
		append($$anchor, fragment);
	};
	if_block(node_1, ($$render) => {
		if (get(loading)) $$render(consequent);
		else if (get(error)) $$render(consequent_1, 1);
		else if (get(groupedDays).length === 0) $$render(consequent_2, 2);
		else $$render(alternate_1, -1);
	});
	reset(div_8);
	reset(div_3);
	reset(div_2);
	reset(div_1);
	reset(div);
	template_effect(() => {
		set_style(div_1, get(modalStyle));
		set_class(button, 1, `segmented-control-button ${get(activeFilter) === "all" ? "selected" : ""}`);
		set_attribute(button, "aria-selected", get(activeFilter) === "all");
		set_class(button_1, 1, `segmented-control-button ${get(activeFilter) === "moved" ? "selected" : ""}`);
		set_attribute(button_1, "aria-selected", get(activeFilter) === "moved");
		set_class(button_2, 1, `segmented-control-button ${get(activeFilter) === "assigned" ? "selected" : ""}`);
		set_attribute(button_2, "aria-selected", get(activeFilter) === "assigned");
	});
	delegated("click", div, function(...$$args) {
		$$props.onClose?.apply(this, $$args);
	});
	delegated("click", div_1, (e) => e.stopPropagation());
	bind_select_value(select, () => get(selectedMemberId), ($$value) => set(selectedMemberId, $$value));
	delegated("click", button, () => set(activeFilter, "all"));
	delegated("click", button_1, () => set(activeFilter, "moved"));
	delegated("click", button_2, () => set(activeFilter, "assigned"));
	append($$anchor, div);
	pop();
}
delegate(["click"]);
//#endregion
//#region src/lib/components/MoveMoneyModal.svelte
var root_2$2 = /* @__PURE__ */ from_html(`<li class="user-data section-item" role="presentation">Inflow:</li> <li class="user-data" role="option"><button type="button"><div class="category-item-container"><div class="category-name truncate" title="Ready to Assign">Ready to Assign</div> <div class="category-available"><span><bdi>$</bdi> </span></div></div></button></li>`, 1);
var root_5$1 = /* @__PURE__ */ from_html(`-<bdi>$</bdi> `, 1);
var root_6$1 = /* @__PURE__ */ from_html(`<bdi>$</bdi> `, 1);
var root_4$2 = /* @__PURE__ */ from_html(`<li class="user-data" role="option"><button type="button"><div class="category-item-container"><div class="category-name truncate"> </div> <div class="category-available"><span><!></span></div></div></button></li>`);
var root_3$2 = /* @__PURE__ */ from_html(`<li class="user-data section-item" role="presentation"> </li> <!>`, 1);
var root_7$1 = /* @__PURE__ */ from_html(`<li class="dropdown-empty-message">No matching categories</li>`);
var root_1$3 = /* @__PURE__ */ from_html(`<div id="move-money-categories-menu" class="dropdown-modal" role="listbox"><div class="dropdown-modal-header">Plan Categories</div> <div class="dropdown-modal-body"><ul class="dropdown-list"><!> <!> <!></ul></div></div>`);
var root_8$1 = /* @__PURE__ */ from_svg(`<svg class="modal-arrow arrow-top" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M 0 100 L 50 0 L 100 100 L 0 100 Z" fill="currentColor"></path></svg>`);
var root_9$1 = /* @__PURE__ */ from_svg(`<svg class="modal-arrow arrow-bottom" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M 0 100 L 50 0 L 100 100 L 0 100 Z" fill="currentColor"></path></svg>`);
var root$3 = /* @__PURE__ */ from_html(`<div class="modal-overlay active ynab-u modal-popup modal-budget modal-budget-move-money" role="presentation" style="pointer-events: auto;"><div class="modal" role="dialog" aria-modal="true" tabindex="-1"><form class="modal-content"><div class="move-header-row"><label for="move-money-amount-input" title="Move money between categories">Move</label> <div class="move-direction-toggle" role="group" aria-label="Transfer Direction"><button type="button">To...</button> <button type="button">From...</button></div></div> <div class="ynab-new-currency-input is-editing move-money-amount legacy-currency-input"><div class="input-wrapper"><input id="move-money-amount-input" class="ember-text-field ember-view" placeholder="enter an amount" type="text" autocomplete="off"/></div></div> <label for="move-money-category-input"> </label> <div class="dropdown-container categories-dropdown-container"><div class="dropdown-textbox-container"><input id="move-money-category-input" class="ember-text-field ember-view query user-data" autocomplete="off" role="combobox" aria-controls="move-money-categories-menu" type="text" placeholder=""/> <button type="button" class="dropdown-textbox-button" aria-label="Toggle category list" title="Toggle category list" tabindex="-1"><svg class="ynab-new-icon dropdown-textbox-icon" width="10" height="10" viewBox="0 0 10 10"><path d="M 1 3.5 L 5 7.5 L 9 3.5 Z" fill="currentColor"></path></svg></button></div> <!></div> <div class="modal-actions"><button class="ynab-button secondary button-cancel" type="button">Cancel</button> <button class="ynab-button primary" type="submit">OK</button></div></form> <!></div></div>`);
function MoveMoneyModal($$anchor, $$props) {
	push($$props, true);
	let direction = /* @__PURE__ */ state("to");
	let amountInput = /* @__PURE__ */ state("");
	let selectedTargetId = /* @__PURE__ */ state(null);
	let selectedTargetName = /* @__PURE__ */ state("");
	let searchQuery = /* @__PURE__ */ state("");
	let isDropdownOpen = /* @__PURE__ */ state(false);
	let isSubmitting = /* @__PURE__ */ state(false);
	let modalHeight = /* @__PURE__ */ state(0);
	let inputRef = /* @__PURE__ */ state(null);
	let comboboxInputRef = /* @__PURE__ */ state(null);
	let dropdownRef = /* @__PURE__ */ state(null);
	function parseAmount(val) {
		const cleaned = val.replace(/,/g, "").replace(/[^0-9.+\-*/() ]/g, "").trim();
		if (!cleaned) return null;
		const mathVal = evaluateMathExpression(cleaned);
		if (mathVal !== null && !isNaN(mathVal) && mathVal > 0) return mathVal;
		const num = parseFloat(cleaned);
		if (!isNaN(num) && num > 0) return num;
		return null;
	}
	let parsedAmount = /* @__PURE__ */ user_derived(() => parseAmount(get(amountInput)));
	let isValid = /* @__PURE__ */ user_derived(() => get(parsedAmount) !== null && get(parsedAmount) > 0 && !!get(selectedTargetId));
	function getCategoryBalance(catId) {
		const b = $$props.budgetLookupMap.get(`${catId}_${$$props.sourceMonth}`);
		return b ? b.balance : 0;
	}
	let readyToAssignMatches = /* @__PURE__ */ user_derived(() => {
		if (!get(searchQuery).trim()) return true;
		const q = get(searchQuery).toLowerCase();
		return "ready to assign".includes(q) || "inflow".includes(q) || "to be budgeted".includes(q) || "rta".includes(q);
	});
	let filteredGroups = /* @__PURE__ */ user_derived(() => {
		const q = get(searchQuery).trim().toLowerCase();
		const result = [];
		const visibleGroups = $$props.groups.filter((g) => !g.hidden && !g.deleted && g.name.trim().toLowerCase() !== "hidden categories");
		for (const g of visibleGroups) {
			const groupCats = $$props.categories.filter((c) => c.group_id === g.group_id && !c.hidden && !c.deleted && c.category_id !== $$props.sourceCategoryId && (!q || c.name.toLowerCase().includes(q) || g.name.toLowerCase().includes(q)));
			if (groupCats.length > 0) result.push({
				group_id: g.group_id,
				name: g.name,
				categories: groupCats
			});
		}
		return result;
	});
	let flatOptions = /* @__PURE__ */ user_derived(() => {
		const list = [];
		if (get(readyToAssignMatches)) list.push({
			id: "ready_to_assign",
			name: "Ready to Assign"
		});
		for (const g of get(filteredGroups)) for (const c of g.categories) list.push({
			id: c.category_id,
			name: c.name
		});
		return list;
	});
	let highlightedIndex = /* @__PURE__ */ state(-1);
	function selectTarget(id, name) {
		set(selectedTargetId, id, true);
		set(selectedTargetName, name, true);
		set(searchQuery, name, true);
		set(isDropdownOpen, false);
		set(highlightedIndex, -1);
	}
	let position = /* @__PURE__ */ user_derived(() => {
		if (!$$props.targetRect) return {
			top: 0,
			left: 0,
			arrowLeft: 0,
			arrowPosition: "top"
		};
		const modalW = 320;
		const spacing = 8;
		const viewportWidth = typeof window !== "undefined" ? window.innerWidth : 1200;
		const buttonCenterX = $$props.targetRect.left + $$props.targetRect.width / 2;
		let left = buttonCenterX - modalW / 2;
		if (left < 10) left = 10;
		if (left + modalW > viewportWidth - 10) left = viewportWidth - modalW - 10;
		const arrowLeft = Math.max(16, Math.min(modalW - 32, buttonCenterX - left - 15));
		const viewportHeight = typeof window !== "undefined" ? window.innerHeight : 800;
		const estimatedHeight = get(modalHeight) > 0 ? get(modalHeight) : 220;
		const spaceBelow = viewportHeight - $$props.targetRect.bottom;
		const placeBelow = spaceBelow > estimatedHeight + spacing || spaceBelow > $$props.targetRect.top;
		let top;
		let arrowPosition;
		if (placeBelow) {
			top = $$props.targetRect.bottom + spacing;
			arrowPosition = "top";
		} else {
			top = $$props.targetRect.top - estimatedHeight - spacing;
			arrowPosition = "bottom";
		}
		return {
			top,
			left,
			arrowLeft,
			arrowPosition
		};
	});
	async function handleMoveSubmit() {
		if (!get(isValid) || !get(parsedAmount) || !get(selectedTargetId) || get(isSubmitting)) return;
		try {
			set(isSubmitting, true);
			const amountToMove = get(parsedAmount);
			const currentSourceBudgeted = $$props.budgetLookupMap.get(`${$$props.sourceCategoryId}_${$$props.sourceMonth}`)?.budgeted ?? 0;
			if (get(direction) === "to") {
				const newSourceBudgeted = currentSourceBudgeted - amountToMove;
				if (get(selectedTargetId) === "ready_to_assign") await syncManager.bulkUpdateBudgets([{
					categoryId: $$props.sourceCategoryId,
					month: $$props.sourceMonth,
					newBudgeted: newSourceBudgeted,
					categoryName: $$props.sourceCategoryName
				}]);
				else {
					const newTargetBudgeted = ($$props.budgetLookupMap.get(`${get(selectedTargetId)}_${$$props.sourceMonth}`)?.budgeted ?? 0) + amountToMove;
					await syncManager.bulkUpdateBudgets([{
						categoryId: $$props.sourceCategoryId,
						month: $$props.sourceMonth,
						newBudgeted: newSourceBudgeted,
						categoryName: $$props.sourceCategoryName
					}, {
						categoryId: get(selectedTargetId),
						month: $$props.sourceMonth,
						newBudgeted: newTargetBudgeted,
						categoryName: get(selectedTargetName)
					}]);
				}
				$$props.onMoved?.($$props.sourceCategoryId, get(selectedTargetId), amountToMove);
			} else {
				const newSourceBudgeted = currentSourceBudgeted + amountToMove;
				if (get(selectedTargetId) === "ready_to_assign") await syncManager.bulkUpdateBudgets([{
					categoryId: $$props.sourceCategoryId,
					month: $$props.sourceMonth,
					newBudgeted: newSourceBudgeted,
					categoryName: $$props.sourceCategoryName
				}]);
				else {
					const newTargetBudgeted = ($$props.budgetLookupMap.get(`${get(selectedTargetId)}_${$$props.sourceMonth}`)?.budgeted ?? 0) - amountToMove;
					await syncManager.bulkUpdateBudgets([{
						categoryId: $$props.sourceCategoryId,
						month: $$props.sourceMonth,
						newBudgeted: newSourceBudgeted,
						categoryName: $$props.sourceCategoryName
					}, {
						categoryId: get(selectedTargetId),
						month: $$props.sourceMonth,
						newBudgeted: newTargetBudgeted,
						categoryName: get(selectedTargetName)
					}]);
				}
				$$props.onMoved?.(get(selectedTargetId), $$props.sourceCategoryId, amountToMove);
			}
			$$props.onClose();
		} catch (e) {
			console.error("[MoveMoneyModal] Error moving money:", e);
		} finally {
			set(isSubmitting, false);
		}
	}
	function handleAmountKeyDown(e) {
		if (e.key === "Escape") {
			e.preventDefault();
			$$props.onClose();
		} else if (e.key === "Enter") {
			e.preventDefault();
			if (get(isValid)) handleMoveSubmit();
			else if (!get(selectedTargetId)) {
				set(isDropdownOpen, true);
				tick().then(() => get(comboboxInputRef)?.focus());
			}
		}
	}
	function handleComboboxKeyDown(e) {
		if (e.key === "Escape") {
			e.preventDefault();
			if (get(isDropdownOpen)) set(isDropdownOpen, false);
			else $$props.onClose();
		} else if (e.key === "ArrowDown") {
			e.preventDefault();
			if (!get(isDropdownOpen)) set(isDropdownOpen, true);
			else set(highlightedIndex, Math.min(get(flatOptions).length - 1, get(highlightedIndex) + 1), true);
		} else if (e.key === "ArrowUp") {
			e.preventDefault();
			if (get(isDropdownOpen)) set(highlightedIndex, Math.max(0, get(highlightedIndex) - 1), true);
		} else if (e.key === "Enter") {
			e.preventDefault();
			if (get(isDropdownOpen) && get(highlightedIndex) >= 0 && get(highlightedIndex) < get(flatOptions).length) {
				const opt = get(flatOptions)[get(highlightedIndex)];
				selectTarget(opt.id, opt.name);
			} else if (get(isValid)) handleMoveSubmit();
		}
	}
	function setDirection(newDirection) {
		if (get(direction) === newDirection) return;
		set(direction, newDirection, true);
		if (newDirection === "to") set(amountInput, $$props.sourceAvailable > 0 ? formatCurrency($$props.sourceAvailable) : "0.00", true);
		else set(amountInput, "0.00");
		tick().then(() => {
			if (get(inputRef)) {
				get(inputRef).focus();
				get(inputRef).select();
			}
		});
	}
	onMount(() => {
		if ($$props.sourceAvailable > 0) {
			set(direction, "to");
			set(amountInput, formatCurrency($$props.sourceAvailable), true);
		} else if ($$props.sourceAvailable < 0) {
			set(direction, "from");
			set(amountInput, formatCurrency(Math.abs($$props.sourceAvailable)), true);
		} else {
			set(direction, "from");
			set(amountInput, "0.00");
		}
		if (get(inputRef)) {
			get(inputRef).focus();
			get(inputRef).select();
		}
		const handleDocumentClick = (e) => {
			if (!e.target.closest(".dropdown-container")) set(isDropdownOpen, false);
		};
		window.addEventListener("click", handleDocumentClick);
		return () => {
			window.removeEventListener("click", handleDocumentClick);
		};
	});
	var div = root$3();
	var div_1 = child(div);
	var form = child(div_1);
	var div_2 = child(form);
	var div_3 = sibling(child(div_2), 2);
	var button = child(div_3);
	var button_1 = sibling(button, 2);
	reset(div_3);
	reset(div_2);
	var div_4 = sibling(div_2, 2);
	var div_5 = child(div_4);
	var input = child(div_5);
	remove_input_defaults(input);
	bind_this(input, ($$value) => set(inputRef, $$value), () => get(inputRef));
	reset(div_5);
	reset(div_4);
	var label = sibling(div_4, 2);
	var text = child(label, true);
	reset(label);
	var div_6 = sibling(label, 2);
	var div_7 = child(div_6);
	var input_1 = child(div_7);
	remove_input_defaults(input_1);
	bind_this(input_1, ($$value) => set(comboboxInputRef, $$value), () => get(comboboxInputRef));
	var button_2 = sibling(input_1, 2);
	reset(div_7);
	var node = sibling(div_7, 2);
	var consequent_3 = ($$anchor) => {
		var div_8 = root_1$3();
		var div_9 = sibling(child(div_8), 2);
		var ul = child(div_9);
		var node_1 = child(ul);
		var consequent = ($$anchor) => {
			var fragment = root_2$2();
			var li = sibling(first_child(fragment), 2);
			var button_3 = child(li);
			var div_10 = child(button_3);
			var div_11 = sibling(child(div_10), 2);
			var span = child(div_11);
			var text_1 = sibling(child(span), 1, true);
			reset(span);
			reset(div_11);
			reset(div_10);
			reset(button_3);
			reset(li);
			template_effect(($0, $1) => {
				set_attribute(li, "aria-selected", get(selectedTargetId) === "ready_to_assign");
				set_class(button_3, 1, `dropdown-list-button ${get(selectedTargetId) === "ready_to_assign" ? "is-selected" : ""} ${get(highlightedIndex) >= 0 && get(flatOptions)[get(highlightedIndex)]?.id === "ready_to_assign" ? "is-highlighted" : ""}`);
				set_attribute(div_11, "title", `$${$0 ?? ""}`);
				set_class(span, 1, `user-data currency tabular-nums ${$$props.rtaAmount > 0 ? "positive" : $$props.rtaAmount < 0 ? "negative" : "zero"}`);
				set_text(text_1, $1);
			}, [() => formatCurrency(Math.abs($$props.rtaAmount)), () => formatCurrency(Math.abs($$props.rtaAmount))]);
			delegated("click", button_3, () => selectTarget("ready_to_assign", "Ready to Assign"));
			append($$anchor, fragment);
		};
		if_block(node_1, ($$render) => {
			if (get(readyToAssignMatches)) $$render(consequent);
		});
		var node_2 = sibling(node_1, 2);
		each(node_2, 17, () => get(filteredGroups), (group) => group.group_id, ($$anchor, group) => {
			var fragment_1 = root_3$2();
			var li_1 = first_child(fragment_1);
			var text_2 = child(li_1);
			reset(li_1);
			each(sibling(li_1, 2), 17, () => get(group).categories, (cat) => cat.category_id, ($$anchor, cat) => {
				const bal = /* @__PURE__ */ user_derived(() => getCategoryBalance(get(cat).category_id));
				var li_2 = root_4$2();
				var button_4 = child(li_2);
				var div_12 = child(button_4);
				var div_13 = child(div_12);
				var text_3 = child(div_13, true);
				reset(div_13);
				var div_14 = sibling(div_13, 2);
				var span_1 = child(div_14);
				var node_4 = child(span_1);
				var consequent_1 = ($$anchor) => {
					var fragment_2 = root_5$1();
					var text_4 = sibling(first_child(fragment_2), 2, true);
					template_effect(($0) => set_text(text_4, $0), [() => formatCurrency(Math.abs(get(bal)))]);
					append($$anchor, fragment_2);
				};
				var alternate = ($$anchor) => {
					var fragment_3 = root_6$1();
					var text_5 = sibling(first_child(fragment_3), 1, true);
					template_effect(($0) => set_text(text_5, $0), [() => formatCurrency(get(bal))]);
					append($$anchor, fragment_3);
				};
				if_block(node_4, ($$render) => {
					if (get(bal) < 0) $$render(consequent_1);
					else $$render(alternate, -1);
				});
				reset(span_1);
				reset(div_14);
				reset(div_12);
				reset(button_4);
				reset(li_2);
				template_effect(($0) => {
					set_attribute(li_2, "aria-selected", get(selectedTargetId) === get(cat).category_id);
					set_class(button_4, 1, `dropdown-list-button ${get(selectedTargetId) === get(cat).category_id ? "is-selected" : ""} ${get(highlightedIndex) >= 0 && get(flatOptions)[get(highlightedIndex)]?.id === get(cat).category_id ? "is-highlighted" : ""}`);
					set_attribute(div_13, "title", get(cat).name);
					set_text(text_3, get(cat).name);
					set_attribute(div_14, "title", `$${$0 ?? ""}`);
					set_class(span_1, 1, `user-data currency tabular-nums ${get(bal) > 0 ? "positive" : get(bal) < 0 ? "negative" : "zero"}`);
				}, [() => formatCurrency(Math.abs(get(bal)))]);
				delegated("click", button_4, () => selectTarget(get(cat).category_id, get(cat).name));
				append($$anchor, li_2);
			});
			template_effect(() => set_text(text_2, `${get(group).name ?? ""}:`));
			append($$anchor, fragment_1);
		});
		var node_5 = sibling(node_2, 2);
		var consequent_2 = ($$anchor) => {
			append($$anchor, root_7$1());
		};
		if_block(node_5, ($$render) => {
			if (!get(readyToAssignMatches) && get(filteredGroups).length === 0) $$render(consequent_2);
		});
		reset(ul);
		reset(div_9);
		reset(div_8);
		bind_this(div_8, ($$value) => set(dropdownRef, $$value), () => get(dropdownRef));
		append($$anchor, div_8);
	};
	if_block(node, ($$render) => {
		if (get(isDropdownOpen)) $$render(consequent_3);
	});
	reset(div_6);
	var div_15 = sibling(div_6, 2);
	var button_5 = child(div_15);
	var button_6 = sibling(button_5, 2);
	reset(div_15);
	reset(form);
	var node_6 = sibling(form, 2);
	var consequent_4 = ($$anchor) => {
		var svg = root_8$1();
		template_effect(() => set_style(svg, `left: ${get(position).arrowLeft ?? ""}px;`));
		append($$anchor, svg);
	};
	var alternate_1 = ($$anchor) => {
		var svg_1 = root_9$1();
		template_effect(() => set_style(svg_1, `left: ${get(position).arrowLeft ?? ""}px;`));
		append($$anchor, svg_1);
	};
	if_block(node_6, ($$render) => {
		if (get(position).arrowPosition === "top") $$render(consequent_4);
		else $$render(alternate_1, -1);
	});
	reset(div_1);
	reset(div);
	template_effect(() => {
		set_style(div_1, `top: ${get(position).top ?? ""}px; left: ${get(position).left ?? ""}px;`);
		set_class(button, 1, `direction-btn ${get(direction) === "to" ? "is-active" : ""}`);
		set_class(button_1, 1, `direction-btn ${get(direction) === "from" ? "is-active" : ""}`);
		set_text(text, get(direction) === "to" ? "To" : "From");
		set_attribute(input_1, "aria-expanded", get(isDropdownOpen));
		button_6.disabled = !get(isValid) || get(isSubmitting);
	});
	delegated("click", div, function(...$$args) {
		$$props.onClose?.apply(this, $$args);
	});
	delegated("click", div_1, (e) => e.stopPropagation());
	delegated("keydown", div_1, (e) => e.stopPropagation());
	event("submit", form, (e) => {
		e.preventDefault();
		handleMoveSubmit();
	});
	delegated("click", button, () => setDirection("to"));
	delegated("click", button_1, () => setDirection("from"));
	delegated("keydown", input, handleAmountKeyDown);
	bind_value(input, () => get(amountInput), ($$value) => set(amountInput, $$value));
	event("focus", input_1, () => {
		set(isDropdownOpen, true);
	});
	delegated("input", input_1, () => {
		set(isDropdownOpen, true);
		set(highlightedIndex, 0);
	});
	delegated("keydown", input_1, handleComboboxKeyDown);
	bind_value(input_1, () => get(searchQuery), ($$value) => set(searchQuery, $$value));
	delegated("click", button_2, (e) => {
		e.stopPropagation();
		set(isDropdownOpen, !get(isDropdownOpen));
		if (get(isDropdownOpen)) tick().then(() => get(comboboxInputRef)?.focus());
	});
	delegated("click", button_5, function(...$$args) {
		$$props.onClose?.apply(this, $$args);
	});
	bind_element_size(div_1, "clientHeight", ($$value) => set(modalHeight, $$value));
	append($$anchor, div);
	pop();
}
delegate([
	"click",
	"keydown",
	"input"
]);
//#endregion
//#region src/lib/components/EditCategoryModal.svelte
var root_1$2 = /* @__PURE__ */ from_html(`<button class="ynab-button secondary button-unhide" type="button">Unhide</button>`);
var root_2$1 = /* @__PURE__ */ from_html(`<button class="ynab-button secondary button-hide" type="button">Hide</button>`);
var root_3$1 = /* @__PURE__ */ from_svg(`<path d="M 0 100 L 50 0 L 100 100 L 0 100 Z"></path>`);
var root_4$1 = /* @__PURE__ */ from_svg(`<path d="M 0 0 L 50 100 L 100 0 L 0 0 Z"></path>`);
var root$2 = /* @__PURE__ */ from_html(`<div class="modal-overlay active ynab-u modal-popup modal-budget-edit-category svelte-1ipreyx" role="presentation" style="pointer-events: auto;"><div class="modal" role="dialog" aria-modal="true" tabindex="-1"><form class="modal-content"><div class="fieldset"><div class="field-with-error"><div><input class="modal-budget-edit-category-name user-data js-focus-on-start svelte-1ipreyx" autocomplete="off"/></div></div></div></form> <div class="modal-actions svelte-1ipreyx"><div class="modal-actions-left svelte-1ipreyx"><!> <button class="ynab-button destructive button-delete" type="button">Delete</button></div> <div class="modal-actions-right svelte-1ipreyx"><button class="ynab-button secondary button-cancel" type="button">Cancel</button> <button class="ynab-button primary" type="button">OK</button></div></div> <svg class="modal-arrow" viewBox="0 0 100 100" preserveAspectRatio="none"><!></svg></div></div>`);
function EditCategoryModal($$anchor, $$props) {
	push($$props, true);
	let isGroup = prop($$props, "isGroup", 3, false), isHidden = prop($$props, "isHidden", 3, false);
	let nameInput = /* @__PURE__ */ state("");
	let isSubmitting = /* @__PURE__ */ state(false);
	let modalHeight = /* @__PURE__ */ state(0);
	let inputRef = /* @__PURE__ */ state(null);
	user_effect(() => {
		set(nameInput, $$props.categoryName, true);
	});
	let isValid = /* @__PURE__ */ user_derived(() => get(nameInput).trim().length > 0);
	let position = /* @__PURE__ */ user_derived(() => {
		if (!$$props.targetRect) return {
			top: 0,
			left: 0,
			arrowLeft: 20,
			arrowPosition: "top"
		};
		const modalW = 380;
		const spacing = 8;
		const viewportWidth = typeof window !== "undefined" ? window.innerWidth : 1200;
		const buttonCenterX = $$props.targetRect.left + $$props.targetRect.width / 2;
		let minLeft = 12;
		if (typeof document !== "undefined") {
			const sidebarEl = document.querySelector(".ynab-u.sidebar, .sidebar, .nav-main");
			if (sidebarEl) {
				const sidebarRect = sidebarEl.getBoundingClientRect();
				minLeft = Math.max(minLeft, sidebarRect.right + 8);
			}
			const contentEl = document.querySelector(".ynab-advanced-plan-root, .ynab-u.content");
			if (contentEl) {
				const contentRect = contentEl.getBoundingClientRect();
				minLeft = Math.max(minLeft, contentRect.left + 8);
			}
		}
		const maxLeft = Math.max(minLeft, viewportWidth - modalW - 12);
		let left = buttonCenterX - modalW / 2;
		left = Math.max(minLeft, Math.min(maxLeft, left));
		const arrowLeft = Math.max(16, Math.min(modalW - 46, buttonCenterX - left - 15));
		const viewportHeight = typeof window !== "undefined" ? window.innerHeight : 800;
		const estimatedHeight = get(modalHeight) > 0 ? get(modalHeight) : 140;
		const spaceBelow = viewportHeight - $$props.targetRect.bottom;
		const placeBelow = spaceBelow > estimatedHeight + spacing || spaceBelow > $$props.targetRect.top;
		let top;
		let arrowPosition;
		if (placeBelow) {
			top = $$props.targetRect.bottom + spacing;
			arrowPosition = "top";
		} else {
			top = $$props.targetRect.top - estimatedHeight - spacing;
			arrowPosition = "bottom";
		}
		return {
			top,
			left,
			arrowLeft,
			arrowPosition
		};
	});
	function handleSave() {
		if (!get(isValid) || get(isSubmitting)) return;
		const trimmed = get(nameInput).trim();
		if (!trimmed) return;
		set(isSubmitting, true);
		$$props.onClose();
		if (trimmed !== $$props.categoryName) (isGroup() ? syncManager.renameCategoryGroup($$props.categoryId, trimmed) : syncManager.renameCategory($$props.categoryId, trimmed)).then(() => $$props.onRenamed?.($$props.categoryId, trimmed)).catch((err) => console.error("[EditCategoryModal] Error renaming category/group:", err)).finally(() => set(isSubmitting, false));
		else set(isSubmitting, false);
	}
	function handleHide() {
		if (get(isSubmitting)) return;
		set(isSubmitting, true);
		$$props.onClose();
		(isGroup() ? syncManager.hideCategoryGroup($$props.categoryId) : syncManager.hideCategory($$props.categoryId)).then(() => $$props.onHidden?.($$props.categoryId)).catch((err) => console.error("[EditCategoryModal] Error hiding category/group:", err)).finally(() => set(isSubmitting, false));
	}
	function handleUnhide() {
		if (get(isSubmitting)) return;
		set(isSubmitting, true);
		$$props.onClose();
		(isGroup() ? syncManager.unhideCategoryGroup($$props.categoryId) : syncManager.unhideCategory($$props.categoryId)).then(() => $$props.onUnhidden?.($$props.categoryId)).catch((err) => console.error("[EditCategoryModal] Error unhiding category/group:", err)).finally(() => set(isSubmitting, false));
	}
	function handleDelete() {
		if (get(isSubmitting)) return;
		set(isSubmitting, true);
		$$props.onClose();
		(isGroup() ? syncManager.deleteCategoryGroup($$props.categoryId) : syncManager.deleteCategory($$props.categoryId)).then(() => $$props.onDeleted?.($$props.categoryId)).catch((err) => console.error("[EditCategoryModal] Error deleting category/group:", err)).finally(() => set(isSubmitting, false));
	}
	function handleKeyDown(e) {
		if (e.key === "Escape") {
			e.preventDefault();
			$$props.onClose();
		} else if (e.key === "Enter") {
			e.preventDefault();
			handleSave();
		}
	}
	onMount(() => {
		set(nameInput, $$props.categoryName, true);
		tick().then(() => {
			if (get(inputRef)) {
				get(inputRef).focus();
				get(inputRef).select();
			}
		});
	});
	var div = root$2();
	var div_1 = child(div);
	var form = child(div_1);
	var div_2 = child(form);
	var div_3 = child(div_2);
	var div_4 = child(div_3);
	var input = child(div_4);
	remove_input_defaults(input);
	bind_this(input, ($$value) => set(inputRef, $$value), () => get(inputRef));
	reset(div_4);
	reset(div_3);
	reset(div_2);
	reset(form);
	var div_5 = sibling(form, 2);
	var div_6 = child(div_5);
	var node = child(div_6);
	var consequent = ($$anchor) => {
		var button = root_1$2();
		template_effect(() => button.disabled = get(isSubmitting));
		delegated("click", button, handleUnhide);
		append($$anchor, button);
	};
	var alternate = ($$anchor) => {
		var button_1 = root_2$1();
		template_effect(() => button_1.disabled = get(isSubmitting));
		delegated("click", button_1, handleHide);
		append($$anchor, button_1);
	};
	if_block(node, ($$render) => {
		if (isHidden()) $$render(consequent);
		else $$render(alternate, -1);
	});
	var button_2 = sibling(node, 2);
	reset(div_6);
	var div_7 = sibling(div_6, 2);
	var button_3 = child(div_7);
	var button_4 = sibling(button_3, 2);
	reset(div_7);
	reset(div_5);
	var svg = sibling(div_5, 2);
	var node_1 = child(svg);
	var consequent_1 = ($$anchor) => {
		append($$anchor, root_3$1());
	};
	var alternate_1 = ($$anchor) => {
		append($$anchor, root_4$1());
	};
	if_block(node_1, ($$render) => {
		if (get(position).arrowPosition === "top") $$render(consequent_1);
		else $$render(alternate_1, -1);
	});
	reset(svg);
	reset(div_1);
	reset(div);
	template_effect(() => {
		set_style(div_1, `top: ${get(position).top ?? ""}px; left: ${get(position).left ?? ""}px;`);
		set_attribute(input, "placeholder", isGroup() ? "Enter category group name" : "Enter category name");
		button_2.disabled = get(isSubmitting);
		button_3.disabled = get(isSubmitting);
		button_4.disabled = !get(isValid) || get(isSubmitting);
		set_style(svg, `left: ${get(position).arrowLeft ?? ""}px; ${get(position).arrowPosition === "top" ? "bottom: 100%; height: 0.9375rem; width: 1.875rem;" : "top: 100%; height: 0.9375rem; width: 1.875rem;"}`);
	});
	delegated("click", div, function(...$$args) {
		$$props.onClose?.apply(this, $$args);
	});
	delegated("click", div_1, (e) => e.stopPropagation());
	delegated("keydown", div_1, (e) => e.stopPropagation());
	event("submit", form, (e) => {
		e.preventDefault();
		handleSave();
	});
	delegated("keydown", input, handleKeyDown);
	bind_value(input, () => get(nameInput), ($$value) => set(nameInput, $$value));
	delegated("click", button_2, handleDelete);
	delegated("click", button_3, function(...$$args) {
		$$props.onClose?.apply(this, $$args);
	});
	delegated("click", button_4, handleSave);
	bind_element_size(div_1, "clientHeight", ($$value) => set(modalHeight, $$value));
	append($$anchor, div);
	pop();
}
delegate(["click", "keydown"]);
//#endregion
//#region src/lib/components/AddCategoryModal.svelte
var root_1$1 = /* @__PURE__ */ from_svg(`<path d="M 0 100 L 50 0 L 100 100 L 0 100 Z"></path>`);
var root_2 = /* @__PURE__ */ from_svg(`<path d="M 0 0 L 50 100 L 100 0 L 0 0 Z"></path>`);
var root$1 = /* @__PURE__ */ from_html(`<div class="modal-overlay active ynab-u modal-popup modal-add-sub-category svelte-vkcid0" role="presentation" style="pointer-events: auto;"><div class="modal svelte-vkcid0" role="dialog" aria-modal="true" tabindex="-1"><form class="modal-content"><div class="fieldset"><div class="field-with-error"><div><input placeholder="New Category" class="modal-budget-edit-category-name user-data js-focus-on-start svelte-vkcid0" autocomplete="off"/></div></div></div></form> <div class="modal-actions svelte-vkcid0"><div class="modal-actions-right svelte-vkcid0"><button class="ynab-button secondary button-cancel" type="button">Cancel</button> <button class="ynab-button primary" type="button">OK</button></div></div> <svg class="modal-arrow" viewBox="0 0 100 100" preserveAspectRatio="none"><!></svg></div></div>`);
function AddCategoryModal($$anchor, $$props) {
	push($$props, true);
	let nameInput = /* @__PURE__ */ state("New Category");
	let isSubmitting = /* @__PURE__ */ state(false);
	let modalHeight = /* @__PURE__ */ state(0);
	let inputRef = /* @__PURE__ */ state(null);
	let isValid = /* @__PURE__ */ user_derived(() => get(nameInput).trim().length > 0);
	let position = /* @__PURE__ */ user_derived(() => {
		if (!$$props.targetRect) return {
			top: 0,
			left: 0,
			arrowLeft: 20,
			arrowPosition: "top"
		};
		const modalW = 240;
		const spacing = 8;
		const viewportWidth = typeof window !== "undefined" ? window.innerWidth : 1200;
		const buttonCenterX = $$props.targetRect.left + $$props.targetRect.width / 2;
		let minLeft = 12;
		if (typeof document !== "undefined") {
			const sidebarEl = document.querySelector(".ynab-u.sidebar, .sidebar, .nav-main");
			if (sidebarEl) {
				const sidebarRect = sidebarEl.getBoundingClientRect();
				minLeft = Math.max(minLeft, sidebarRect.right + 8);
			}
			const contentEl = document.querySelector(".ynab-advanced-plan-root, .ynab-u.content");
			if (contentEl) {
				const contentRect = contentEl.getBoundingClientRect();
				minLeft = Math.max(minLeft, contentRect.left + 8);
			}
		}
		const maxLeft = Math.max(minLeft, viewportWidth - modalW - 12);
		let left = buttonCenterX - modalW / 2;
		left = Math.max(minLeft, Math.min(maxLeft, left));
		const arrowLeft = Math.max(16, Math.min(modalW - 46, buttonCenterX - left - 15));
		const viewportHeight = typeof window !== "undefined" ? window.innerHeight : 800;
		const estimatedHeight = get(modalHeight) > 0 ? get(modalHeight) : 120;
		const spaceBelow = viewportHeight - $$props.targetRect.bottom;
		const placeBelow = spaceBelow > estimatedHeight + spacing || spaceBelow > $$props.targetRect.top;
		let top;
		let arrowPosition;
		if (placeBelow) {
			top = $$props.targetRect.bottom + spacing;
			arrowPosition = "top";
		} else {
			top = $$props.targetRect.top - estimatedHeight - spacing;
			arrowPosition = "bottom";
		}
		return {
			top,
			left,
			arrowLeft,
			arrowPosition
		};
	});
	function handleSave() {
		if (!get(isValid) || get(isSubmitting)) return;
		const trimmed = get(nameInput).trim();
		if (!trimmed) return;
		set(isSubmitting, true);
		$$props.onClose();
		syncManager.createCategory($$props.groupId, trimmed).then((createdCat) => {
			$$props.onCreated?.(createdCat);
		}).catch((err) => {
			console.error("[AddCategoryModal] Error creating category:", err);
		}).finally(() => {
			set(isSubmitting, false);
		});
	}
	function handleKeyDown(e) {
		if (e.key === "Escape") {
			e.preventDefault();
			$$props.onClose();
		} else if (e.key === "Enter") {
			e.preventDefault();
			handleSave();
		}
	}
	onMount(() => {
		set(nameInput, "New Category");
		tick().then(() => {
			if (get(inputRef)) {
				get(inputRef).focus();
				get(inputRef).select();
			}
		});
	});
	var div = root$1();
	var div_1 = child(div);
	var form = child(div_1);
	var div_2 = child(form);
	var div_3 = child(div_2);
	var div_4 = child(div_3);
	var input = child(div_4);
	remove_input_defaults(input);
	bind_this(input, ($$value) => set(inputRef, $$value), () => get(inputRef));
	reset(div_4);
	reset(div_3);
	reset(div_2);
	reset(form);
	var div_5 = sibling(form, 2);
	var div_6 = child(div_5);
	var button = child(div_6);
	var button_1 = sibling(button, 2);
	reset(div_6);
	reset(div_5);
	var svg = sibling(div_5, 2);
	var node = child(svg);
	var consequent = ($$anchor) => {
		append($$anchor, root_1$1());
	};
	var alternate = ($$anchor) => {
		append($$anchor, root_2());
	};
	if_block(node, ($$render) => {
		if (get(position).arrowPosition === "top") $$render(consequent);
		else $$render(alternate, -1);
	});
	reset(svg);
	reset(div_1);
	reset(div);
	template_effect(() => {
		set_style(div_1, `top: ${get(position).top ?? ""}px; left: ${get(position).left ?? ""}px;`);
		button.disabled = get(isSubmitting);
		button_1.disabled = !get(isValid) || get(isSubmitting);
		set_style(svg, `left: ${get(position).arrowLeft ?? ""}px; ${get(position).arrowPosition === "top" ? "bottom: 100%; height: 0.9375rem; width: 1.875rem;" : "top: 100%; height: 0.9375rem; width: 1.875rem;"}`);
	});
	delegated("click", div, function(...$$args) {
		$$props.onClose?.apply(this, $$args);
	});
	delegated("click", div_1, (e) => e.stopPropagation());
	delegated("keydown", div_1, (e) => e.stopPropagation());
	event("submit", form, (e) => {
		e.preventDefault();
		handleSave();
	});
	delegated("keydown", input, handleKeyDown);
	bind_value(input, () => get(nameInput), ($$value) => set(nameInput, $$value));
	delegated("click", button, function(...$$args) {
		$$props.onClose?.apply(this, $$args);
	});
	delegated("click", button_1, handleSave);
	bind_element_size(div_1, "clientHeight", ($$value) => set(modalHeight, $$value));
	append($$anchor, div);
	pop();
}
delegate(["click", "keydown"]);
//#endregion
//#region node_modules/svelte/src/transition/index.js
/** @import { BlurParams, CrossfadeParams, DrawParams, FadeParams, FlyParams, ScaleParams, SlideParams, TransitionConfig } from './public' */
/** @param {number} x */
var linear$1 = (x) => x;
/** @param {number} t */
function cubic_out(t) {
	const f = t - 1;
	return f * f * f + 1;
}
/**
* Animates the opacity of an element from 0 to the current opacity for `in` transitions and from the current opacity to 0 for `out` transitions.
*
* @param {Element} node
* @param {FadeParams} [params]
* @returns {TransitionConfig}
*/
function fade(node, { delay = 0, duration = 400, easing = linear$1 } = {}) {
	const o = +getComputedStyle(node).opacity;
	return {
		delay,
		duration,
		easing,
		css: (t) => `opacity: ${t * o}`
	};
}
/**
* Slides an element in and out.
*
* @param {Element} node
* @param {SlideParams} [params]
* @returns {TransitionConfig}
*/
function slide(node, { delay = 0, duration = 400, easing = cubic_out, axis = "y" } = {}) {
	const style = getComputedStyle(node);
	const opacity = +style.opacity;
	const primary_property = axis === "y" ? "height" : "width";
	const primary_property_value = parseFloat(style[primary_property]);
	const secondary_properties = axis === "y" ? ["top", "bottom"] : ["left", "right"];
	const capitalized_secondary_properties = secondary_properties.map((e) => `${e[0].toUpperCase()}${e.slice(1)}`);
	const padding_start_value = parseFloat(style[`padding${capitalized_secondary_properties[0]}`]);
	const padding_end_value = parseFloat(style[`padding${capitalized_secondary_properties[1]}`]);
	const margin_start_value = parseFloat(style[`margin${capitalized_secondary_properties[0]}`]);
	const margin_end_value = parseFloat(style[`margin${capitalized_secondary_properties[1]}`]);
	const border_width_start_value = parseFloat(style[`border${capitalized_secondary_properties[0]}Width`]);
	const border_width_end_value = parseFloat(style[`border${capitalized_secondary_properties[1]}Width`]);
	return {
		delay,
		duration,
		easing,
		css: (t) => `overflow: hidden;opacity: ${Math.min(t * 20, 1) * opacity};${primary_property}: ${t * primary_property_value}px;padding-${secondary_properties[0]}: ${t * padding_start_value}px;padding-${secondary_properties[1]}: ${t * padding_end_value}px;margin-${secondary_properties[0]}: ${t * margin_start_value}px;margin-${secondary_properties[1]}: ${t * margin_end_value}px;border-${secondary_properties[0]}-width: ${t * border_width_start_value}px;border-${secondary_properties[1]}-width: ${t * border_width_end_value}px;min-${primary_property}: 0`
	};
}
//#endregion
//#region node_modules/svelte/src/motion/utils.js
/**
* @param {any} obj
* @returns {obj is Date}
*/
function is_date(obj) {
	return Object.prototype.toString.call(obj) === "[object Date]";
}
//#endregion
//#region node_modules/svelte/src/easing/index.js
/**
* @param {number} t
* @returns {number}
*/
function linear(t) {
	return t;
}
/**
* @param {number} t
* @returns {number}
*/
function cubicInOut(t) {
	return t < .5 ? 4 * t * t * t : .5 * Math.pow(2 * t - 2, 3) + 1;
}
/**
* @param {number} t
* @returns {number}
*/
function cubicOut(t) {
	const f = t - 1;
	return f * f * f + 1;
}
//#endregion
//#region node_modules/svelte/src/motion/tweened.js
/** @import { Task } from '../internal/client/types' */
/** @import { Tweened, TweenOptions } from './public' */
/**
* @template T
* @param {T} a
* @param {T} b
* @returns {(t: number) => T}
*/
function get_interpolator(a, b) {
	if (a === b || a !== a) return () => a;
	const type = typeof a;
	if (type !== typeof b || Array.isArray(a) !== Array.isArray(b)) throw new Error("Cannot interpolate values of different type");
	if (Array.isArray(a)) {
		const arr = b.map((bi, i) => {
			return get_interpolator(
				/** @type {Array<any>} */
				a[i],
				bi
			);
		});
		return (t) => arr.map((fn) => fn(t));
	}
	if (type === "object") {
		if (!a || !b) throw new Error("Object cannot be null");
		if (is_date(a) && is_date(b)) {
			const an = a.getTime();
			const delta = b.getTime() - an;
			return (t) => new Date(an + t * delta);
		}
		const keys = Object.keys(b);
		/** @type {Record<string, (t: number) => T>} */
		const interpolators = {};
		keys.forEach((key) => {
			interpolators[key] = get_interpolator(a[key], b[key]);
		});
		return (t) => {
			/** @type {Record<string, any>} */
			const result = {};
			keys.forEach((key) => {
				result[key] = interpolators[key](t);
			});
			return result;
		};
	}
	if (type === "number") {
		const delta = b - a;
		return (t) => a + t * delta;
	}
	return () => b;
}
/**
* A tweened store in Svelte is a special type of store that provides smooth transitions between state values over time.
*
* @deprecated Use [`Tween`](https://svelte.dev/docs/svelte/svelte-motion#Tween) instead
* @template T
* @param {T} [value]
* @param {TweenOptions<T>} [defaults]
* @returns {Tweened<T>}
*/
function tweened(value, defaults = {}) {
	const store = writable(value);
	/** @type {Task} */
	let task;
	let target_value = value;
	/**
	* @param {T} new_value
	* @param {TweenOptions<T>} [opts]
	*/
	function set(new_value, opts) {
		target_value = new_value;
		if (value == null) {
			store.set(value = new_value);
			return Promise.resolve();
		}
		/** @type {Task | null} */
		let previous_task = task;
		let started = false;
		let { delay = 0, duration = 400, easing = linear, interpolate = get_interpolator } = {
			...defaults,
			...opts
		};
		if (duration === 0) {
			if (previous_task) {
				previous_task.abort();
				previous_task = null;
			}
			store.set(value = target_value);
			return Promise.resolve();
		}
		const start = raf.now() + delay;
		/** @type {(t: number) => T} */
		let fn;
		task = loop((now) => {
			if (now < start) return true;
			if (!started) {
				fn = interpolate(value, new_value);
				if (typeof duration === "function") duration = duration(value, new_value);
				started = true;
			}
			if (previous_task) {
				previous_task.abort();
				previous_task = null;
			}
			const elapsed = now - start;
			if (elapsed > duration) {
				store.set(value = new_value);
				return false;
			}
			store.set(value = fn(easing(elapsed / duration)));
			return true;
		});
		return task.promise;
	}
	return {
		set,
		update: (fn, opts) => set(fn(target_value, value), opts),
		subscribe: store.subscribe
	};
}
//#endregion
//#region src/routes/+page.svelte
var root_4 = /* @__PURE__ */ from_html(`<button type="button"> </button>`);
var root_3 = /* @__PURE__ */ from_html(`<div class="modal absolute top-full left-1/2 z-50 mt-3 -translate-x-1/2 select-none" role="dialog" aria-modal="true" style="display: block; width: 224px; position: absolute !important; opacity: 1 !important; transform: scale(1) !important; pointer-events: auto !important; z-index: 50 !important;"><div class="ynab-calendar"><div class="month-picker"><div class="month-picker-years"><div class="month-picker-years-item month-picker-prev-year"><button class="ghost-button primary is-icon-only type-body month-picker-nav-button" title="Previous Year" type="button"><svg class="ynab-new-icon" width="24" height="24"><use href="#icon_sprite_chevron_left_circle"></use></svg></button></div> <div class="month-picker-years-item month-picker-selected-year"> </div> <div class="month-picker-years-item month-picker-next-year"><button class="ghost-button primary is-icon-only type-body month-picker-nav-button" title="Next Year" type="button"><svg class="ynab-new-icon" width="24" height="24"><use href="#icon_sprite_chevron_right_circle"></use></svg></button></div></div> <div class="month-picker-months"></div></div></div> <svg class="modal-arrow" viewBox="0 0 100 100" preserveAspectRatio="none" style="left: 50%; transform: translateX(-50%); bottom: 100%; height: 0.9375rem; width: 1.875rem;"><path d="M 0 100 L 50 0 L 100 100 L 0 100 Z"></path></svg></div>`);
var root_5 = /* @__PURE__ */ from_html(`<div class="flex w-full items-center gap-3"><span class="text-[12px] font-semibold whitespace-nowrap text-[color:var(--labelPrimary)] opacity-60 select-none"> </span> <div class="relative flex h-2 flex-1 items-center"><input type="range" min="0" class="month-scrubber-slider py-1.5 focus:outline-none"/></div> <span class="text-[12px] font-semibold whitespace-nowrap text-[color:var(--labelPrimary)] opacity-60 select-none"> </span></div>`);
var root_6 = /* @__PURE__ */ from_html(`<div class="pointer-events-none absolute top-full z-50 mt-2 flex -translate-x-1/2 transform items-center gap-1.5 rounded-md border border-[color:var(--separatorStrong,#334155)] bg-[color:var(--backgroundPrimary,#0f172a)] px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap text-[color:var(--labelPrimary,#f1f5f9)] shadow-lg"><!> <span> </span></div>`);
var root_7 = /* @__PURE__ */ from_html(`<col/> <col/> <col/> <col/>`, 1);
var root_8 = /* @__PURE__ */ from_html(`<button class="absolute top-2.5 right-2 text-slate-400 hover:text-slate-200"><!></button>`);
var root_10 = /* @__PURE__ */ from_html(`<span class="py-0.2 rounded border border-indigo-500/30 bg-indigo-500/20 px-1.5 text-[9px] font-extrabold tracking-wider text-indigo-300 uppercase shadow-sm shadow-indigo-500/10">Current</span>`);
var root_13 = /* @__PURE__ */ from_html(`<span class="scheduled-indicator-dot"></span>`);
var root_12 = /* @__PURE__ */ from_html(`<div role="button" tabindex="0"><!> <div class="to-be-budgeted-heading-wrapper"><h1><div class="to-be-budgeted-amount select-none"><span><bdi> </bdi> </span> <svg class="ynab-new-icon" width="10" height="10" aria-hidden="true"><use href="#icon_sprite_info_circle_fill"></use></svg></div> <div class="to-be-budgeted-label select-none">Ready to Assign</div></h1></div></div>`);
var root_15 = /* @__PURE__ */ from_html(`<span class="scheduled-indicator-dot"></span>`);
var root_14 = /* @__PURE__ */ from_html(`<div role="button" tabindex="0"><!> <div class="to-be-budgeted-heading-wrapper"><h1><div class="to-be-budgeted-amount select-none"><span><bdi> </bdi> </span> <svg class="ynab-new-icon" width="10" height="10" aria-hidden="true"><use href="#icon_sprite_info_circle_fill"></use></svg></div> <div class="to-be-budgeted-label select-none">Rollover RTA</div></h1></div></div>`);
var root_17 = /* @__PURE__ */ from_html(`<span class="scheduled-indicator-dot" style="top: 4px !important; right: 0px !important;"></span>`);
var root_18 = /* @__PURE__ */ from_html(`<div class="flex items-center justify-between"><span class="font-medium"> </span> <span class="text-rose-405 font-mono font-bold"> </span></div>`);
var root_19 = /* @__PURE__ */ from_html(`<div class="flex items-center justify-between rounded-lg border border-indigo-500/10 bg-indigo-500/5 px-2 py-1.5"><span class="font-bold text-indigo-300">Rollover RTA</span> <span class="font-mono font-bold text-indigo-400"> </span></div>`);
var root_20 = /* @__PURE__ */ from_html(`<span class="scheduled-indicator-dot" style="top: 4px !important; right: 0px !important;"></span>`);
var root_21 = /* @__PURE__ */ from_html(`<button type="button" class="hover:text-emerald-350 cursor-pointer border-0 bg-transparent p-0 font-mono font-bold text-emerald-400 underline transition"> </button>`);
var root_22 = /* @__PURE__ */ from_html(`<span class="font-mono font-bold text-emerald-400"> </span>`);
var root_23 = /* @__PURE__ */ from_html(`<div class="flex items-center justify-between border-t border-slate-850 pt-3 select-text"><span class="font-sans text-[12.5px] font-extrabold text-slate-200">Total RTA</span> <span> </span></div>`);
var root_24 = /* @__PURE__ */ from_html(`<div class="flex animate-pulse flex-col items-center justify-center py-12 text-center"><!> <p class="text-[10px] font-semibold text-[color:var(--labelSecondary)]">Loading transactions...</p></div>`);
var root_25 = /* @__PURE__ */ from_html(`<div class="flex flex-col items-center justify-center py-12 text-center"><p class="text-xs font-semibold text-[color:var(--labelSecondary)]">No Inflow Transactions</p></div>`);
var root_27 = /* @__PURE__ */ from_html(`<tr><td class="ynab-table-col user-data account-column"> </td><td class="ynab-table-col user-data date-column"> </td><td class="ynab-table-col user-data"> </td><td class="ynab-table-col user-data"> </td><td> <bdi>$</bdi> </td></tr>`);
var root_26 = /* @__PURE__ */ from_html(`<div class="ynab-table-wrapper" style="max-height: 220px !important; overflow-y: auto !important; overscroll-behavior: contain !important;"><table class="ynab-table ynab-table-5-col"><colgroup><col style="width: 20%;"/><col style="width: 20%;"/><col style="width: 20%;"/><col style="width: 20%;"/><col style="width: 20%;"/></colgroup><thead class="ynab-table-head"><tr class="ynab-table-row"><th class="ynab-table-col user-data">Account</th><th class="ynab-table-col user-data is-sorting">Date</th><th class="ynab-table-col user-data">Payee</th><th class="ynab-table-col user-data">Memo</th><th class="ynab-table-col user-data amount-column">Amount</th></tr></thead><tbody class="ynab-table-body"></tbody></table></div>`);
var root_16 = /* @__PURE__ */ from_html(`<div style="display: block !important; position: absolute !important;"><div class="rta-popup-inner" style="overflow: hidden; width: 100%;"><div class="rta-popup-wrapper"><div class="rta-popup-panel" style="width: 50%; flex-shrink: 0; box-sizing: border-box;"><div class="flex w-full flex-col space-y-3.5 text-left font-sans select-none"><div class="flex items-center justify-between border-b border-slate-850 pb-2.5"><span class="font-sans text-[11px] font-extrabold tracking-wider text-indigo-400 uppercase">RTA Breakdown & Rollover</span> <button type="button" class="cursor-pointer rounded-lg border border-slate-850 p-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"><!></button></div> <div class="flex flex-col space-y-3 text-xs text-slate-350"><div class="flex items-center justify-between"><span class="relative pr-4 font-medium"> <!></span> <span class="font-mono font-bold text-slate-200"> </span></div> <!> <div class="flex items-center justify-between"><span class="font-medium">Assigned this month</span> <span class="font-mono font-bold text-slate-200"> </span></div> <!> <div class="flex items-center justify-between border-t border-slate-800/40 pt-1"><span class="relative pr-4 font-medium">Inflow this month <!></span> <!></div> <div class="flex items-center justify-between"><span class="font-medium">Assigned in future months</span> <span class="font-mono font-bold text-slate-200"> </span></div></div> <!></div></div> <div class="rta-popup-panel" style="width: 50%; flex-shrink: 0; box-sizing: border-box; display: flex; flex-direction: column; height: 100%;"><div class="flex h-full w-full flex-col text-left font-sans"><div class="flex items-center justify-between pb-2"><button type="button" class="flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-[11px] font-extrabold tracking-wider text-indigo-400 uppercase transition hover:text-indigo-300"><!> Back</button> <button type="button" class="cursor-pointer rounded-lg border border-slate-850 p-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"><!></button></div> <div class="flex-1 space-y-2 pr-1 text-xs" style="overflow: visible !important; max-height: none !important;"><!></div></div></div></div></div> <svg class="modal-arrow" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M 0 100 L 50 0 L 100 100 L 0 100 Z"></path></svg></div>`);
var root_28 = /* @__PURE__ */ from_html(`<div class="modal ynab-assign-modal centered-popover absolute top-full z-30 mt-3.5 w-80 text-left font-sans select-none" role="dialog" aria-modal="true" style="display: block !important; position: absolute !important;"><div class="budget-breakdown-assign-money"><div class="modal-content"><div class="budget-breakdown-assign-money-controls"><button type="button" class="active"><svg class="ynab-new-icon" width="16" height="16"><use href="#icon_sprite_lightning"></use></svg> Auto</button> <button type="button">Cancel</button></div> <div class="inspector-quick-budget"><div class="option-groups"><div><button class="budget-inspector-button js-focus-on-start underfunded" type="button"><div>Underfunded</div> <div><strong class="user-data"><span><bdi>$</bdi> </span></strong></div></button></div> <div><button class="budget-inspector-button assigned-last month" type="button"><div>Assigned Last Month</div> <div><strong class="user-data"><span><bdi>$</bdi> </span></strong></div></button> <button class="budget-inspector-button spent-last month" type="button"><div>Spent Last Month</div> <div><strong class="user-data"><span><bdi>$</bdi> </span></strong></div></button> <button class="budget-inspector-button average-assigned" title="Feeling average? Fund all of your categories with your historical average assigned." type="button"><div>Average Assigned</div> <div><strong class="user-data"><span><bdi>$</bdi> </span></strong></div></button> <button class="budget-inspector-button average-spent" title="Assign your historical average spent. Though you're above average in my book." type="button"><div>Average Spent</div> <div><strong class="user-data"><span><bdi>$</bdi> </span></strong></div></button></div> <div><button class="budget-inspector-button set-available amount to zero" title="Want to start from zero? Set the available amounts of all of your categories to $0.00, making the funds ready to assign. It's like a mini Fresh Start!" type="button"><div>Reset Available Amounts</div> <div><strong class="user-data"><span><bdi> </bdi> </span></strong></div></button> <button class="budget-inspector-button reset-assigned amount" title="Reset all assigned amounts for this month, in case you want a do-over." type="button"><div>Reset Assigned Amounts</div> <div><strong class="user-data"><span><bdi>$</bdi> </span></strong></div></button></div></div></div></div></div> <svg class="modal-arrow" viewBox="0 0 100 100" preserveAspectRatio="none" style="left: 50%; transform: translateX(-50%); bottom: 100%; height: 0.9375rem; width: 1.875rem;"><path d="M 0 100 L 50 0 L 100 100 L 0 100 Z"></path></svg></div>`);
var root_29 = /* @__PURE__ */ from_html(`<span class="note-indicator-dot"></span>`);
var root_30 = /* @__PURE__ */ from_html(`<div class="ynab-multimonth-note-popover absolute top-full z-30 mt-3.5 flex w-72 flex-col space-y-3.5 rounded-2xl border border-slate-800 bg-ynab-bg-popover/95 p-4 text-left font-sans shadow-2xl backdrop-blur-xl select-none" role="dialog" aria-modal="true" style="display: block !important; position: absolute !important;"><div class="modal-content"><textarea class="ember-text-area ember-view user-data border-slate-750 h-24 w-full resize-none rounded-lg border bg-slate-900 p-2.5 text-xs text-slate-100 transition-colors outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500" placeholder="Enter a note..."></textarea></div> <div class="modal-actions flex justify-end"><button class="ynab-button primary rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-500" type="button">OK</button></div> <svg class="modal-arrow" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M 0 100 L 50 0 L 100 100 L 0 100 Z"></path></svg></div>`);
var root_11 = /* @__PURE__ */ from_html(`<div class="relative flex w-full flex-col items-center px-2" data-rta-container=""><div class="budget-header-item budget-header-totals relative w-full"><div class="flex w-full items-stretch gap-1.5"><!> <!></div> <!></div></div> <div class="month-header-icon-row"><div class="header-icon-wrapper"><button title="Auto-Assign" type="button"><!></button> <!></div> <div class="header-icon-wrapper"><button type="button"><!></button> <!> <!></div></div>`, 1);
var root_9 = /* @__PURE__ */ from_html(`<th><div class="flex flex-col items-center space-y-2 py-0.5"><div class="flex items-center justify-center space-x-1.5"><span> </span> <!></div> <!></div></th>`);
var root_32 = /* @__PURE__ */ from_html(`<div class="mt-1.5 w-full pr-2 text-right"><span class="currency text-sm font-bold text-[color:var(--labelHeading)] tabular-nums select-all"> <bdi>$</bdi> </span></div>`);
var root_33 = /* @__PURE__ */ from_html(`<span class="scheduled-indicator-dot"></span>`);
var root_34 = /* @__PURE__ */ from_html(`<div class="mt-1.5 flex w-full items-center justify-end pr-[2px] text-right"><span><bdi> </bdi> </span></div>`);
var root_35 = /* @__PURE__ */ from_html(`<span class="scheduled-indicator-dot"></span>`);
var root_36 = /* @__PURE__ */ from_html(`<div class="flex w-full items-center justify-end pr-1 text-right"><div> </div></div>`);
var root_38 = /* @__PURE__ */ from_html(`<button class="inspector-category-edit inline-flex shrink-0 cursor-pointer items-center justify-center p-0.5 text-[var(--labelSecondary,#a0a0a0)] transition hover:text-[var(--labelPrimary,#222222)]" type="button"><svg class="ynab-new-icon fill-secondary" width="16" height="16"><use href="#icon_sprite_pencil"></use></svg></button>`);
var root_42 = /* @__PURE__ */ from_html(`<div class="flex flex-col items-center justify-center space-y-2.5 px-2 py-3 text-center"><div class="space-y-1"><h5 class="text-xs font-bold text-slate-350">No Group Target</h5> <p class="text-[11px] leading-normal font-medium text-slate-500">Set a target to manage this entire group's funding goals
																		together.</p></div> <button type="button" class="bg-indigo-550/10 cursor-pointer rounded-lg border border-indigo-500/35 px-3 py-1.5 text-[10.5px] font-bold text-indigo-400 transition hover:bg-indigo-500/20">+ Set a Group Target</button></div>`);
var root_44 = /* @__PURE__ */ from_html(`<div><label for="groupTargetAmount" class="mb-1 block text-[10px] font-bold text-slate-400">Amount</label> <input id="groupTargetAmount" type="number" step="0.01" class="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/50 disabled:opacity-60" placeholder="0.00"/></div>`);
var root_45 = /* @__PURE__ */ from_html(`<div class="h-3 w-3 animate-spin rounded-full border border-white border-t-transparent"></div>`);
var root_43 = /* @__PURE__ */ from_html(`<div class="flex flex-col space-y-3 pt-2"><div><label for="groupTargetType" class="mb-1 block text-[10px] font-bold text-slate-400">Target Type</label> <select id="groupTargetType" class="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/50 disabled:opacity-60"><option>No Target</option><option>Needed for Spending</option><option>Target Category Balance</option><option>Target Category Balance by Date</option><option>Monthly Savings Builder</option></select></div> <!> <div class="flex items-center space-x-2 pt-2"><button type="button" class="flex cursor-pointer items-center space-x-1.5 rounded-lg bg-indigo-500 px-4 py-1.5 text-[11px] font-bold tracking-wide text-white shadow-sm transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"><!> <span>Save</span></button> <button type="button" class="cursor-pointer rounded-lg bg-slate-800 px-4 py-1.5 text-[11px] font-bold tracking-wide text-slate-300 transition hover:bg-slate-700 disabled:opacity-50">Cancel</button></div></div>`);
var root_46 = /* @__PURE__ */ from_html(`<div class="flex flex-col space-y-3 pt-2"><div class="flex items-center justify-between rounded-lg border border-slate-800/60 bg-slate-900/50 px-3 py-2"><span class="text-xs font-semibold text-slate-400"> </span> <span class="font-mono text-xs font-bold text-indigo-400"> </span></div> <button type="button" class="w-full cursor-pointer rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-[10px] font-bold tracking-wide text-slate-300 transition hover:border-indigo-500/50 hover:bg-slate-700 hover:text-indigo-300">Edit Target</button></div>`);
var root_41 = /* @__PURE__ */ from_html(`<div class="flex flex-col pt-0.5"><!></div>`);
var root_47 = /* @__PURE__ */ from_html(`<!> <span>Assigning...</span>`, 1);
var root_48 = /* @__PURE__ */ from_html(`<!> <span>Auto-Assign</span>`, 1);
var root_52 = /* @__PURE__ */ from_html(`<div class="flex flex-col"><button type="button" class="from-indigo-550 hover:to-violet-550 flex w-full cursor-pointer items-center justify-between rounded-xl border border-indigo-500/35 bg-gradient-to-r to-violet-600 px-3.5 py-2.5 text-[11px] font-black tracking-wider text-slate-100 uppercase shadow-md shadow-indigo-950/35 transition duration-150 hover:scale-[1.01] hover:from-indigo-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"><span>Underfunded</span> <span class="rounded-md bg-white/10 px-2 py-0.5 font-mono text-slate-100"> </span></button></div>`);
var root_53 = /* @__PURE__ */ from_html(`<button type="button" class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-2 text-left text-[11px] font-bold text-slate-400 transition duration-150 hover:border-slate-700/60 hover:bg-slate-900/20 hover:text-slate-350 disabled:cursor-not-allowed disabled:opacity-50"><span> </span> <span class="font-mono text-slate-200"> </span></button>`);
var root_54 = /* @__PURE__ */ from_html(`<button type="button" class="flex w-full cursor-pointer items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-left text-[11px] font-extrabold tracking-wider text-emerald-400 uppercase shadow-sm transition duration-150 hover:border-emerald-400/50 hover:bg-emerald-500/20 hover:text-emerald-300 hover:shadow-emerald-500/5 disabled:cursor-not-allowed disabled:opacity-50"><span>Reduce Overfunding</span> <span class="rounded-md bg-emerald-500/10 px-2 py-0.5 font-mono text-emerald-300"> </span></button>`);
var root_51 = /* @__PURE__ */ from_html(`<div class="flex flex-col space-y-3.5 pt-0.5"><!> <div class="flex flex-col space-y-1.5"></div> <div class="flex flex-col space-y-1.5"><!> <button type="button" class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-2 text-left text-[11px] font-bold text-slate-400 transition duration-150 hover:border-slate-700/60 hover:bg-slate-900/20 hover:text-slate-350 disabled:cursor-not-allowed disabled:opacity-50"><span>Reset Available Amount</span> <span class="font-mono text-slate-200"> </span></button> <button type="button" class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-2 text-left text-[11px] font-bold text-slate-400 transition duration-150 hover:border-slate-700/60 hover:bg-slate-900/20 hover:text-slate-350 disabled:cursor-not-allowed disabled:opacity-50"><span>Reset Assigned Amount</span> <span class="font-mono text-slate-200">$0.00</span></button></div></div>`);
var root_56 = /* @__PURE__ */ from_html(`<div class="relative"><textarea placeholder="Add a group note... (Press Enter to save, Shift+Enter for new line)" rows="6" class="w-full resize-none rounded-lg border border-slate-850 bg-slate-950/70 px-3 py-2 font-sans text-xs leading-relaxed font-medium text-slate-200 placeholder-slate-600 transition outline-none focus:border-indigo-500/50 focus:ring-2 focus:ring-indigo-500/10"></textarea></div> <div class="flex items-center justify-end px-0.5 pt-1 text-[10px] font-semibold text-slate-500"><button type="button" class="cursor-pointer rounded border border-indigo-500/25 bg-indigo-500/10 px-2.5 py-1 font-bold text-indigo-400 transition select-none hover:bg-indigo-500/25 hover:text-indigo-300 active:scale-95">Save Note</button></div>`, 1);
var root_37 = /* @__PURE__ */ from_html(`<div class="flex flex-col space-y-1 border-b border-slate-800/80 pb-3"><div class="flex items-center justify-between"><div class="text-[10px] font-bold text-indigo-400">Category Group Inspector</div> <button type="button" class="cursor-pointer rounded-lg border border-slate-850 p-1 text-slate-400 transition hover:bg-slate-850 hover:text-slate-200" title="Collapse Inspector"><!></button></div> <div class="flex items-center justify-between"><div class="inspector-category-name user-data group mr-1.5 flex min-w-0 flex-1 cursor-pointer items-center space-x-1.5"><div class="user-entered-text min-w-0 flex-1"><h4 class="pr-1 text-sm leading-snug font-bold break-words whitespace-normal text-slate-100"> </h4></div> <!></div></div></div> <div class="bg-indigo-550/[0.02] flex flex-col space-y-3 rounded-xl border border-indigo-950/20 p-3.5 font-sans"><button type="button" class="flex w-full cursor-pointer items-center justify-between px-0.5 text-left transition duration-150 outline-none focus:outline-none"><div class="flex items-center space-x-1.5 text-xs font-bold text-[var(--labelHeading,#0f172a)]"><!> <span>Target Status</span></div> <!></button> <!></div> <div class="bg-indigo-550/[0.02] flex flex-col space-y-3 rounded-xl border border-indigo-950/20 p-3.5 font-sans"><button type="button" class="flex w-full cursor-pointer items-center justify-between px-0.5 text-left transition duration-150 outline-none focus:outline-none"><div class="flex items-center space-x-1.5 text-[9.5px] font-black tracking-widest text-indigo-400/90 uppercase"><!></div> <!></button> <!></div> <!>`, 1);
var root_60 = /* @__PURE__ */ from_svg(`<svg width="13" height="13" viewBox="-1 -1 2 2" class="icon-circle-progress complete fill-current" xmlns="http://www.w3.org/2000/svg"><defs><clipPath><path class="checkmark" transform="scale(.015) rotate(90) translate(-35, -28)" d="M62.7217 10.8417L30.1078 58.1502C29.4223 59.1438 28.4948 59.977 27.3909 60.5596C26.2858 61.1429 25.0439 61.454 23.773 61.454C22.5022 61.454 21.2603 61.1429 20.1551 60.5596C19.0513 59.977 18.1247 59.1451 17.4392 58.1515L1.27863 34.7095C0.350892 33.4061 -0.0848857 31.8439 0.0136661 30.2872C0.113302 28.7133 0.756408 27.1933 1.8757 26.0008L1.91649 25.9574L1.95863 25.9151C2.66751 25.2047 3.53559 24.6456 4.50937 24.2916C5.484 23.9373 6.53103 23.8009 7.57331 23.8971C8.61533 23.9933 9.61275 24.3184 10.4957 24.838C11.3768 25.3567 12.1179 26.0535 12.6786 26.8673L23.7732 42.9608L51.3201 3.00222C51.8809 2.18833 52.6235 1.48932 53.5048 0.970699C54.3877 0.451064 55.3851 0.126086 56.4272 0.0299405C57.4695 -0.0662309 58.5165 0.0703119 59.4911 0.424682C60.4648 0.778745 61.3328 1.33782 62.0417 2.04835L62.0837 2.09048L62.1244 2.13382C63.2435 3.32618 63.8866 4.84599 63.9863 6.41967C64.0849 7.97627 63.6493 9.53835 62.7217 10.8417Z"></path></clipPath></defs><circle r=".9" cx="0" cy="0" stroke-width=".2" fill="none" class="outer"></circle><circle r=".65" cx="0" cy="0" class="inner"></circle></svg>`);
var root_61 = /* @__PURE__ */ from_svg(`<svg width="13" height="13" class="icon-snooze fill-current" viewBox="0 0 48 47"><path d="M22.5 14h-20c-1.5 0-2 1.5-2 2.5S1 19 2.5 19h14L.7 41l-.1.2A3 3 0 0 0 0 43v2.5c0 1 .7 1.6 2 1.5h20.5c1.5 0 2-1.5 2-2.5s-.5-2.5-2-2.5h-14s12.7-17.6 15.4-22l.1-.1c.4-.6.5-1.2.5-1.9v-2.5c0-1.1-.6-1.5-2-1.5M46 0H31c-1.1 0-1.5 1.1-1.5 1.9s.4 1.9 1.5 1.9h10.6l-12 16.7v.1c-.3.4-.5.9-.5 1.4v1.9c0 .7.6 1.2 1.5 1H46c1.2 0 1.6-1 1.6-1.8s-.4-1.9-1.6-1.9H35.4S45.1 7.9 47.1 4.5c.3-.5.5-1 .5-1.5V1.1C47.6.3 47 0 6 0"></path></svg>`);
var root_62 = /* @__PURE__ */ from_svg(`<svg width="13" height="13" viewBox="-1 -1 2 2" class="icon-circle-progress fill-current" xmlns="http://www.w3.org/2000/svg"><defs><clipPath><path></path></clipPath></defs><circle r=".9" cx="0" cy="0" stroke-width=".2" fill="none" class="outer"></circle><circle r=".65" cx="0" cy="0" class="inner"></circle></svg>`);
var root_65 = /* @__PURE__ */ from_html(`<div class="inspector-message-row mt-1 border-t border-[var(--ynab-separator-standard,#e2e8f0)]/30 pt-1"><div class="inspector-message-label" title="This is how much you can safely spend without touching money set aside for upcoming transactions.">Available After Upcoming</div> <div class="inspector-message-currency"><span> <bdi>$</bdi> </span></div></div>`);
var root_64 = /* @__PURE__ */ from_html(`<div class="loan-account-inspector-record-payment-message inspector-message positive mt-2" tabindex="0"><div class="inspector-message-row"><a href="#" class="inspector-message-label future-transactions-link" title="Click here to show the full list of upcoming transactions for the month."> </a> <div class="inspector-message-currency"><span class="user-data currency negative tabular-nums">−<bdi>$</bdi> </span></div></div> <!></div>`);
var root_63 = /* @__PURE__ */ from_html(`<div class="card-body" id="controls-available-balance"><div class="ynab-breakdown"><div tabindex="0"><div>Cash Left Over From Last Month</div> <div class="user-data"><span class="user-data currency positive tabular-nums"> <bdi>$</bdi> </span></div></div> <div tabindex="0"><div>Assigned This Month</div> <div class="user-data"><span class="user-data currency positive tabular-nums"> <bdi>$</bdi> </span></div></div> <div tabindex="0"><div>Cash Spending</div> <div><span> <bdi>$</bdi> </span></div></div> <div tabindex="0"><div>Credit Spending</div> <div><span> <bdi>$</bdi> </span></div></div></div> <!></div>`);
var root_66 = /* @__PURE__ */ from_svg(`<svg width="16" height="16" viewBox="-1 -1 2 2" xmlns="http://www.w3.org/2000/svg"><circle r=".9" cx="0" cy="0" stroke-width=".2" fill="none" class="outer"></circle><circle r=".65" cx="0" cy="0" class="inner"></circle></svg>`);
var root_70 = /* @__PURE__ */ from_html(`<dl><dt>Every</dt> <dd class="ynab-new-inspector-goals-day-of-week goal-options-select user-data"><div class="x-select-container"><select class="js-x-select" aria-label="Select Day of Week"><option>Sunday</option><option>Monday</option><option>Tuesday</option><option>Wednesday</option><option>Thursday</option><option>Friday</option><option>Saturday</option></select></div></dd></dl> <dl><dt>Next month I want to</dt> <dd><div class="type-dropdown target-behavior-dropdown"><div class="ynab-new-dropdown js-ynab-new-dropdown"><select class="js-x-select w-full" aria-label="Target Behavior"><option> </option><option> </option></select></div></div></dd></dl>`, 1);
var root_72 = /* @__PURE__ */ from_html(`<option> </option>`);
var root_71 = /* @__PURE__ */ from_html(`<dl><dt>By</dt> <dd class="ynab-new-inspector-goals-day-of-month goal-options-select user-data"><div class="x-select-container"><select class="js-x-select" aria-label="Select Day of Month"><option>Last Day of Month</option><!></select></div></dd></dl> <dl><dt>Next month I want to</dt> <dd><div class="type-dropdown target-behavior-dropdown"><div class="ynab-new-dropdown js-ynab-new-dropdown"><select class="js-x-select w-full" aria-label="Target Behavior"><option> </option><option> </option><option> </option></select></div></div></dd></dl>`, 1);
var root_73 = /* @__PURE__ */ from_html(`<dl><dt aria-label="By">By</dt> <dd class="ynab-new-inspector-goals-calendar-select"><div class="date-picker"><div class="date-picker-input"><input class="ember-text-field ember-view date-picker-input-field user-data" aria-haspopup="true" aria-expanded="false" title="Date" placeholder="YYYY-MM-DD" type="date"/></div></div></dd></dl> <dl><dt>Next year I want to</dt> <dd><div class="type-dropdown target-behavior-dropdown"><div class="ynab-new-dropdown js-ynab-new-dropdown"><select class="js-x-select w-full" aria-label="Target Behavior"><option> </option><option> </option><option> </option></select></div></div></dd></dl>`, 1);
var root_76 = /* @__PURE__ */ from_html(`<option> </option>`);
var root_75 = /* @__PURE__ */ from_html(`<dl><dt>Every</dt> <dd class="ynab-new-inspector-goals-repeats-options user-data flex items-center space-x-2"><div class="x-select-container"><select class="js-x-select cadence-frequency-selector" aria-label="Select Interval"></select></div> <div class="x-select-container"><select class="js-x-select cadence-selector" aria-label="Select Unit of Time"><option>Month</option><option>Year</option></select></div></dd></dl>`);
var root_74 = /* @__PURE__ */ from_html(`<dl><dt>I want to</dt> <dd><div class="type-dropdown target-behavior-dropdown"><div class="ynab-new-dropdown js-ynab-new-dropdown"><select class="js-x-select w-full" aria-label="Target Behavior"><option> </option><option> </option><option> </option></select></div></div></dd></dl> <dl><dt aria-label="Due on">Due on</dt> <dd class="ynab-new-inspector-goals-calendar-select"><div class="date-picker"><div class="date-picker-input"><input class="ember-text-field ember-view date-picker-input-field user-data" aria-haspopup="true" aria-expanded="false" title="Date" placeholder="YYYY-MM-DD" type="date"/></div></div></dd></dl> <div class="frequency-repeat mb-2"><button role="checkbox" type="button"><svg class="switch-toggle" xmlns="http://www.w3.org/2000/svg"><rect></rect><circle></circle></svg> Repeat</button></div> <!>`, 1);
var root_77 = /* @__PURE__ */ from_html(`<div class="target-start-month-toggle mt-3 border-t border-[var(--ynab-separator-standard,rgba(255,255,255,0.08))] pt-2.5"><button role="checkbox" type="button"><svg class="switch-toggle" xmlns="http://www.w3.org/2000/svg"><rect></rect><circle></circle></svg> <span class="text-[11.5px] leading-snug">Start target in <strong> </strong> <span class="block text-[10px] text-[var(--labelSecondary,#94a3b8)]"> </span></span></button></div>`);
var root_78 = /* @__PURE__ */ from_html(`<button class="ghost-button destructive type-body-large flex cursor-pointer items-center" type="button"><svg class="ynab-new-icon mr-1" width="16" height="16"><use href="#icon_sprite_trash_can"></use></svg> Delete</button>`);
var root_69 = /* @__PURE__ */ from_html(`<div class="ynab-new-inspector-goals-edit-goal"><div class="budget-inspector-goals-edit-section"><div class="goal-body"><dl><dd><div class="segmented-control textOnlyOption frequency-group" role="tablist" tabindex="0"><button role="tab" id="frequency_weekly" type="button">Weekly</button> <button role="tab" id="frequency_monthly" type="button">Monthly</button> <button role="tab" id="frequency_yearly" type="button">Yearly</button> <button role="tab" id="frequency_custom" type="button">Custom</button></div> <dl><dt> </dt> <dd class="user-data"><div class="ynab-new-currency-input mod-left-aligned text-input"><div class="input-wrapper"><span class="currency-symbol mr-1 font-medium text-[var(--labelSecondary,#94a3b8)] select-none">$</span> <input class="ember-text-field ember-view" title="Target Amount" aria-label="Target Amount" type="text" inputmode="decimal" placeholder="0.00"/></div></div></dd></dl> <!></dd></dl> <!></div> <div class="goal-actions"><div class="actions flex items-center justify-between"><div class="actions-left"><!></div> <div class="actions-right flex items-center space-x-2"><button class="ghost-button primary type-body-large cursor-pointer" type="button">Cancel</button> <button class="ynab-button primary cursor-pointer" type="button">Save Target</button></div></div></div></div></div>`);
var root_80 = /* @__PURE__ */ from_html(`<div class="flex flex-col items-center justify-center space-y-2.5 px-2 py-3 text-center"><div class="space-y-1"><h5 class="text-xs font-bold text-[var(--labelPrimary,#1e293b)]">No Target Setup</h5> <p class="text-[11px] leading-normal font-medium text-[var(--labelSecondary,#64748b)]">Set a target to keep your budget on track.</p></div> <button type="button" class="ynab-button secondary cursor-pointer !px-3 !py-1.5 !text-[11px] !font-bold">+ Set a Target</button></div>`);
var root_82 = /* @__PURE__ */ from_html(`<button type="button" class="ynab-button secondary inline-flex cursor-pointer items-center gap-1 !px-2.5 !py-1 !text-[11px] !font-bold"><span> </span> <!></button>`);
var root_81 = /* @__PURE__ */ from_html(`<div class="flex flex-col items-center justify-center space-y-2.5 px-2 py-3 text-center"><div class="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--fillSecondary,rgba(255,255,255,0.06))] text-[var(--labelSecondary,#94a3b8)]"><!></div> <div class="space-y-1"><h5 class="text-xs font-bold text-[var(--labelPrimary,#1e293b)]"> </h5> <p class="mx-auto max-w-[240px] text-[11px] leading-normal font-medium text-[var(--labelSecondary,#64748b)]"> </p></div> <div class="mt-1 flex items-center justify-center gap-2"><!> <button type="button" class="ghost-button primary cursor-pointer !px-2.5 !py-1 !text-[11px] !font-bold">Edit Target</button></div></div>`);
var root_84 = /* @__PURE__ */ from_html(`<svg class="ynab-new-icon progress-complete-icon" width="16" height="16"><use href="#icon_sprite_check_circle_fill"></use></svg> <div class="donut" style="clip: rect(auto, auto, auto, auto);"><div class="left half-circle positive" style="transform: rotate(360deg);"></div> <div class="right half-circle positive" style="transform: rotate(180deg);"></div></div>`, 1);
var root_85 = /* @__PURE__ */ from_html(`<span class="label"><span class="percent"> </span><span>%</span></span> <div class="donut"><div class="left half-circle positive"></div> <div class="right half-circle positive"></div></div>`, 1);
var root_86 = /* @__PURE__ */ from_html(`<span class="label"><span class="percent"> </span><span>%</span></span> <div class="donut"><div class="left half-circle warning"></div> <div class="right half-circle warning"></div></div>`, 1);
var root_92 = /* @__PURE__ */ from_html(`<div class="goal-snooze"><button role="checkbox" type="button"><svg class="switch-toggle" xmlns="http://www.w3.org/2000/svg"><rect></rect><circle></circle></svg> Snooze target for this month</button> <span class="info-icon-tooltip" title="Snoozing a target ignores its funding requirement in the budget cell alerts for this month."><a href="#"><svg class="ynab-new-icon" width="16" height="16"><use href="#icon_sprite_question_mark_circle"></use></svg></a></span></div>`);
var root_83 = /* @__PURE__ */ from_html(`<div class="target-inspector-header"><div class="header-bottom"><h2 class="target-behavior"> </h2> <div class="target-by-date"> </div></div></div> <hr/> <div class="donut-container"><div class="donut-wrapper"><!> <div class="shadow"></div></div></div> <div><div class="impact-message-content"><!></div></div> <div class="target-breakdown"><div class="target-breakdown-item"><div class="target-breakdown-item-label"><!></div> <div class="target-breakdown-item-value"><span><bdi>$</bdi> </span></div></div> <div class="target-breakdown-item"><div class="target-breakdown-item-label"> </div> <div class="target-breakdown-item-value"><span class="user-data currency positive tabular-nums"><bdi>$</bdi> </span></div></div> <hr/> <div class="target-breakdown-item font-bold"><div class="target-breakdown-item-label">To Go</div> <div class="target-breakdown-item-value"><span><bdi>$</bdi> </span></div></div></div> <button class="ynab-button secondary w-full cursor-pointer" type="button">Edit Target</button> <!>`, 1);
var root_68 = /* @__PURE__ */ from_html(`<div class="card-body" id="controls-target"><div class="target-inspector"><!></div></div>`);
var root_94 = /* @__PURE__ */ from_html(`<div class="mb-3.5"><button class="budget-inspector-button underfunded" type="button"><div>Underfunded</div> <div><strong class="user-data"><span class="user-data currency warning tabular-nums"><bdi>$</bdi> </span></strong></div></button></div>`);
var root_95 = /* @__PURE__ */ from_html(`<button class="budget-inspector-button reduce-overfunding" title="Reduce overassigned categories." type="button"><div>Reduce Overfunding</div> <div><strong class="user-data"><span class="user-data currency negative tabular-nums">−<bdi>$</bdi> </span></strong></div></button>`);
var root_93 = /* @__PURE__ */ from_html(`<div class="card-body" id="controls-auto-assign"><div class="inspector-quick-budget"><!> <div class="option-groups"><div><button class="budget-inspector-button assigned-last month" type="button"><div>Assigned Last Month</div> <div><strong class="user-data"><span class="user-data currency positive tabular-nums"><bdi>$</bdi> </span></strong></div></button> <button class="budget-inspector-button spent-last month" type="button"><div>Spent Last Month</div> <div><strong class="user-data"><span class="user-data currency positive tabular-nums"><bdi>$</bdi> </span></strong></div></button> <button class="budget-inspector-button average-assigned" title="Feeling average? Fund all of your categories with your historical average assigned." type="button"><div>Average Assigned</div> <div><strong class="user-data"><span class="user-data currency positive tabular-nums"><bdi>$</bdi> </span></strong></div></button> <button class="budget-inspector-button average-spent" title="Assign your historical average spent. Though you're above average in my book." type="button"><div>Average Spent</div> <div><strong class="user-data"><span class="user-data currency positive tabular-nums"><bdi>$</bdi> </span></strong></div></button></div> <div><button class="budget-inspector-button set-available-amount-to-zero" title="Want to start from zero?" type="button"><div>Reset Available Amount</div> <div><strong class="user-data"><span class="user-data currency zero tabular-nums"><bdi>$</bdi> </span></strong></div></button> <button class="budget-inspector-button reset-assigned-amount" title="Reset all assigned amounts for this month, in case you want a do-over." type="button"><div>Reset Assigned Amount</div> <div><strong class="user-data" title="$0.00"><span class="user-data currency zero tabular-nums"><bdi>$</bdi>0.00</span></strong></div></button> <!></div></div></div></div>`);
var root_58 = /* @__PURE__ */ from_html(`<div class="budget-breakdown"><div class="budget-inspector-category-header"><div class="budget-inspector-category flex w-full items-center justify-between"><div class="inspector-category-name user-data group mr-1.5 flex min-w-0 flex-1 cursor-pointer items-center space-x-1.5"><div class="user-entered-text min-w-0 flex-1"><h1 class="pr-1 text-sm leading-snug font-bold break-words whitespace-normal text-[var(--labelHeading,#0f172a)]"> </h1></div> <button class="inspector-category-edit inline-flex shrink-0 cursor-pointer items-center justify-center p-0.5 text-[var(--labelSecondary,#a0a0a0)] transition hover:text-[var(--labelPrimary,#222222)]" type="button"><svg class="ynab-new-icon fill-secondary" width="16" height="16"><use href="#icon_sprite_pencil"></use></svg></button></div> <button type="button" class="shrink-0 cursor-pointer rounded-lg border border-[var(--ynab-separator-standard,#e2e8f0)] p-1 text-[var(--labelSecondary,#a0a0a0)] transition hover:bg-[var(--backgroundSecondary,#f1f5f9)]" title="Collapse Inspector"><!></button></div></div> <section class="card budget-breakdown-available-balance"><button class="card-roll-up w-full cursor-pointer text-left outline-none focus:outline-none" type="button"><h2 class="flex w-full items-center justify-between"><span class="flex items-center">Available Balance <svg width="12" height="12"><use href="#icon_sprite_chevron_down"></use></svg></span> <div role="button" tabindex="0" title="Click to move money"><!> <span> <bdi>$</bdi> </span></div></h2></button> <!></section> <section class="card target-inspector-card"><div class="ynab-new-inspector-goals"><button class="card-roll-up w-full cursor-pointer text-left outline-none focus:outline-none" type="button"><h2 class="flex w-full items-center justify-between"><span class="flex items-center"><!> <span class="align-middle">Target</span> <svg width="12" height="12"><use href="#icon_sprite_chevron_down"></use></svg></span></h2></button> <!></div></section> <section class="card budget-breakdown-auto-assign"><button class="card-roll-up w-full cursor-pointer text-left outline-none focus:outline-none" type="button"><h2 class="flex w-full items-center justify-between"><span class="flex items-center"><svg class="ynab-new-icon mr-1.5 align-middle" width="16" height="16"><use href="#icon_sprite_lightning"></use></svg> <span class="align-middle">Auto-Assign</span> <svg width="12" height="12"><use href="#icon_sprite_chevron_down"></use></svg></span></h2></button> <!></section> <section class="card"><div><h2>Notes</h2> <p class="inspector-category-note user-data"><textarea placeholder="Click to enter a note..."></textarea></p></div></section></div>`);
var root_97 = /* @__PURE__ */ from_html(`<!> <span>Assigning...</span>`, 1);
var root_98 = /* @__PURE__ */ from_html(`<!> <span>Bulk Auto-Assign</span>`, 1);
var root_102 = /* @__PURE__ */ from_html(`<div class="flex flex-col"><button type="button" class="from-indigo-550 hover:to-violet-550 flex w-full cursor-pointer items-center justify-between rounded-xl border border-indigo-500/35 bg-gradient-to-r to-violet-600 px-3.5 py-2.5 text-[11px] font-black tracking-wider text-slate-100 uppercase shadow-md shadow-indigo-950/35 transition duration-150 hover:scale-[1.01] hover:from-indigo-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"><span>Underfunded</span> <span class="rounded-md bg-white/10 px-2 py-0.5 font-mono text-slate-100"> </span></button></div>`);
var root_103 = /* @__PURE__ */ from_html(`<button type="button" class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-2 text-left text-[11px] font-bold text-slate-400 transition duration-150 hover:border-slate-700/60 hover:bg-slate-900/20 hover:text-slate-350 disabled:cursor-not-allowed disabled:opacity-50"><span> </span> <span class="font-mono text-slate-200"> </span></button>`);
var root_104 = /* @__PURE__ */ from_html(`<button type="button" class="flex w-full cursor-pointer items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-left text-[11px] font-extrabold tracking-wider text-emerald-400 uppercase shadow-sm transition duration-150 hover:border-emerald-400/50 hover:bg-emerald-500/20 hover:text-emerald-300 hover:shadow-emerald-500/5 disabled:cursor-not-allowed disabled:opacity-50"><span>Reduce Overfunding</span> <span class="rounded-md bg-emerald-500/10 px-2 py-0.5 font-mono text-emerald-300"> </span></button>`);
var root_101 = /* @__PURE__ */ from_html(`<div class="flex flex-col space-y-3.5 pt-0.5"><!> <div class="flex flex-col space-y-1.5"></div> <div class="flex flex-col space-y-1.5"><!> <button type="button" class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-2 text-left text-[11px] font-bold text-slate-400 transition duration-150 hover:border-slate-700/60 hover:bg-slate-900/20 hover:text-slate-350 disabled:cursor-not-allowed disabled:opacity-50"><span>Reset Available Amount</span> <span class="font-mono text-slate-200"> </span></button> <button type="button" class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-2 text-left text-[11px] font-bold text-slate-400 transition duration-150 hover:border-slate-700/60 hover:bg-slate-900/20 hover:text-slate-350 disabled:cursor-not-allowed disabled:opacity-50"><span>Reset Assigned Amount</span> <span class="font-mono text-slate-200">$0.00</span></button></div> <button class="w-full cursor-pointer rounded-lg border border-slate-800 bg-slate-900/55 py-1.5 text-xs font-bold text-slate-400 transition hover:bg-slate-850 hover:text-slate-200">Cancel Selection</button></div>`);
var root_96 = /* @__PURE__ */ from_html(`<div class="flex flex-col space-y-1 border-b border-slate-800/80 pb-3"><div class="flex items-center justify-between"><div class="text-[10px] font-bold text-indigo-400">Bulk Inspector</div> <button type="button" class="cursor-pointer rounded-lg border border-slate-850 p-1 text-slate-400 transition hover:bg-slate-850 hover:text-slate-200" title="Collapse Inspector"><!></button></div> <h4 class="text-sm font-black text-slate-100"> </h4></div> <div class="bg-indigo-550/[0.02] flex flex-col space-y-3 rounded-xl border border-indigo-950/20 p-3.5 font-sans"><button type="button" class="flex w-full cursor-pointer items-center justify-between px-0.5 text-left transition duration-150 outline-none focus:outline-none"><div class="flex items-center space-x-1.5 text-[9.5px] font-black tracking-widest text-indigo-400/90 uppercase"><!></div> <!></button> <!></div> <div class="space-y-2 rounded-lg border border-slate-850 bg-slate-950/20 p-3.5 text-xs leading-relaxed font-semibold text-slate-400"><div class="font-sans text-[9.5px] font-bold tracking-wider text-indigo-400 uppercase">Bulk Operation Guide</div> <p class="font-sans text-[11px] leading-relaxed font-medium text-slate-400/90"> </p> <div class="h-[1px] bg-slate-850"></div> <p class="text-[10px] leading-normal font-medium text-slate-500">• <strong>Underfunded</strong> refuels active targets to match goals.<br/> • <strong>Assigned Last</strong> replicates the exact values from last
													month.<br/> • <strong>Spent Last</strong> offsets average spending to mirror last month's
													actual activity.</p></div>`, 1);
var root_31 = /* @__PURE__ */ from_html(`<th><div class="mb-1.5 flex w-full items-center justify-between"><div class="budget-table-cell-checkbox"><button class="ynab-checkbox ynab-checkbox-button" role="checkbox" type="button" title="Select all in month"><svg width="13" height="13"><use href="#icon_sprite_check"></use></svg></button></div> <span class="block pr-2 text-xs font-medium tracking-wider text-slate-455 uppercase select-none">Assigned</span></div> <!></th> <th><!> <span class="mb-1 block pr-[2px] text-right text-xs font-medium tracking-wider text-slate-455 uppercase">Activity</span> <!></th> <th><!> <span class="mb-1 block pr-3 text-right text-xs font-medium tracking-wider text-slate-455 uppercase">Available</span> <!></th> <th><aside class="budget-inspector absolute top-full left-0 z-20 flex flex-col space-y-4 overflow-y-auto border-r-4 border-b border-slate-800 p-4.5 font-sans text-xs leading-normal font-normal text-slate-350 !normal-case shadow-2xl select-text"><!></aside></th>`, 1);
var root_107 = /* @__PURE__ */ from_html(`<div class="budget-table-cell-activity budget-table-cell-flexed w-full justify-end"><button class="budget-number user-data" tabindex="0" type="button"><span><bdi> </bdi> </span></button></div>`);
var root_108 = /* @__PURE__ */ from_html(`<div class="budget-table-cell-activity budget-table-cell-flexed w-full justify-end"><div class="budget-number user-data px-1" aria-disabled="true"><span class="user-data currency zero font-medium text-[color:var(--labelTertiary)] tabular-nums"><bdi>$</bdi>0.00</span></div></div>`);
var root_106 = /* @__PURE__ */ from_html(`<td>-</td> <td><!></td> <td><div class="flex w-full items-center justify-end pr-1 text-right"><div> </div></div></td> <td style="padding: 0;"></td>`, 1);
var root_105 = /* @__PURE__ */ from_html(`<tr class="group is-sub-category transition-colors duration-150"><td class="sticky-border-r-b sticky left-0 z-[30] cursor-pointer bg-ynab-sticky-cat px-4 py-1.5 pl-8 text-sm font-normal text-[color:var(--labelPrimary)] transition-colors duration-150 group-hover:bg-ynab-sticky-cat-hover" title="Uncategorized Transactions"><div class="flex w-full min-w-0 items-center overflow-hidden"><div class="budget-table-cell-name w-full min-w-0"><div class="budget-table-cell-button budget-table-cell-edit-category user-data min-w-0 flex-1"><div class="budget-table-cell-edit-category-label"><button title="Uncategorized Transactions" class="truncate">Uncategorized Transactions</button></div></div></div></div></td><!></tr>`);
var root_111 = /* @__PURE__ */ from_html(`<button type="button" class="flex h-3.5 w-3.5 items-center justify-center rounded transition-colors hover:bg-slate-700/50 focus:outline-none"><!></button>`);
var root_114 = /* @__PURE__ */ from_html(`<button type="button" class="budget-table-cell-add-category ml-1 inline-flex shrink-0 cursor-pointer items-center justify-center border-none bg-transparent p-0 opacity-0 shadow-none transition-opacity outline-none group-hover:opacity-100 hover:bg-transparent focus:opacity-100 focus:outline-none" aria-label="Add Category" title="Add Category"><svg class="ynab-new-icon fill-current text-[var(--actionPrimary,#3b82f6)] hover:text-[var(--actionPrimaryActive,#2563eb)]" width="14" height="14" viewBox="0 0 16 16"><use href="#icon_sprite_plus_circle_fill"></use><path fill-rule="evenodd" d="M8 15A7 7 0 1 0 8 1a7 7 0 0 0 0 14zm.75-10.25a.75.75 0 0 0-1.5 0v2.5h-2.5a.75.75 0 0 0 0 1.5h2.5v2.5a.75.75 0 0 0 1.5 0v-2.5h2.5a.75.75 0 0 0 0-1.5h-2.5v-2.5z" clip-rule="evenodd"></path></svg></button>`);
var root_116 = /* @__PURE__ */ from_html(`<button type="button" class="flex-shrink-0 cursor-pointer rounded p-1 text-amber-400 transition-colors hover:bg-slate-800/60 hover:text-amber-300" title="Deactivate group budget (unlink category edits)"><!></button> <div class="min-w-0 flex-1 pr-1 pl-1.5"><div class="ynab-new-currency-input is-editing w-full"><div class="input-wrapper"><input type="text" class="ember-text-field ember-view is-editing w-full" style="text-align: right !important; padding-right: 8px !important; padding-left: 8px !important;"/></div></div></div>`, 1);
var root_117 = /* @__PURE__ */ from_html(`<button type="button" class="flex-shrink-0 cursor-pointer rounded p-1 text-slate-500 transition-colors hover:bg-slate-800/40 hover:text-indigo-400" title="Activate group-level budgeting (link category edits)"><!></button> <div class="flex-grow text-right"><span style="text-align: right !important; padding-right: 8px !important; padding-left: 8px !important;" class="ynab-multimonth-display-val user-data currency font-bold text-[color:var(--labelHeading)] tabular-nums select-all"> <bdi>$</bdi> </span></div>`, 1);
var root_118 = /* @__PURE__ */ from_html(`<span class="scheduled-indicator-dot"></span>`);
var root_119 = /* @__PURE__ */ from_html(`<div class="budget-table-cell-activity budget-table-cell-flexed w-full justify-end"><button class="budget-number user-data" tabindex="0" type="button"><span><bdi> </bdi> </span></button></div>`);
var root_120 = /* @__PURE__ */ from_html(`<div class="budget-table-cell-activity budget-table-cell-flexed w-full justify-end"><div class="budget-number user-data px-1" aria-disabled="true"><span class="user-data currency zero font-bold text-[color:var(--labelHeading)] tabular-nums"><bdi>$</bdi>0.00</span></div></div>`);
var root_121 = /* @__PURE__ */ from_html(`<span class="scheduled-indicator-dot"></span>`);
var root_115 = /* @__PURE__ */ from_html(`<td><div class="relative flex w-full items-center space-x-1"><div class="budget-table-cell-checkbox"><button class="ynab-checkbox ynab-checkbox-button" role="checkbox" type="button" title="Select entire group"><svg width="13" height="13"><use></use></svg></button></div> <!></div></td> <td><!> <!></td> <td><!> <div class="flex w-full items-center justify-end pr-1 text-right"><div> </div></div></td> <td style="padding: 0;"></td>`, 1);
var root_123 = /* @__PURE__ */ from_html(`<tr class="border-b border-slate-900/30 bg-slate-900/10"><td class="px-5 py-6 text-center font-medium text-slate-400"><div class="flex items-center justify-center space-x-3 select-none"><div class="h-4.5 w-4.5 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent"></div> <span class="text-[13px] font-bold tracking-wide text-indigo-400">Loading Hidden Categories from database...</span></div></td></tr>`);
var root_129 = /* @__PURE__ */ from_html(`<span class="scheduled-indicator-dot"></span>`);
var root_130 = /* @__PURE__ */ from_html(`<div class="budget-table-cell-activity budget-table-cell-flexed w-full justify-end"><button class="budget-number user-data" tabindex="0" type="button"><span><bdi> </bdi> </span></button></div>`);
var root_131 = /* @__PURE__ */ from_html(`<div class="budget-table-cell-activity budget-table-cell-flexed w-full justify-end"><div class="budget-number user-data px-1" aria-disabled="true"><span class="user-data currency zero font-medium text-[color:var(--labelTertiary)] tabular-nums"><bdi>$</bdi>0.00</span></div></div>`);
var root_132 = /* @__PURE__ */ from_html(`<span class="scheduled-indicator-dot"></span>`);
var root_134 = /* @__PURE__ */ from_svg(`<svg width="12" height="12" viewBox="-1 -1 2 2" class="icon-circle-progress complete" xmlns="http://www.w3.org/2000/svg"><defs><clipPath><path class="checkmark" transform="scale(.015) rotate(90) translate(-35, -28)" d="M62.7217 10.8417L30.1078 58.1502C29.4223 59.1438 28.4948 59.977 27.3909 60.5596C26.2858 61.1429 25.0439 61.454 23.773 61.454C22.5022 61.454 21.2603 61.1429 20.1551 60.5596C19.0513 59.977 18.1247 59.1451 17.4392 58.1515L1.27863 34.7095C0.350892 33.4061 -0.0848857 31.8439 0.0136661 30.2872C0.113302 28.7133 0.756408 27.1933 1.8757 26.0008L1.91649 25.9574L1.95863 25.9151C2.66751 25.2047 3.53559 24.6456 4.50937 24.2916C5.484 23.9373 6.53103 23.8009 7.57331 23.8971C8.61533 23.9933 9.61275 24.3184 10.4957 24.838C11.3768 25.3567 12.1179 26.0535 12.6786 26.8673L23.7732 42.9608L51.3201 3.00222C51.8809 2.18833 52.6235 1.48932 53.5048 0.970699C54.3877 0.451064 55.3851 0.126086 56.4272 0.0299405C57.4695 -0.0662309 58.5165 0.0703119 59.4911 0.424682C60.4648 0.778745 61.3328 1.33782 62.0417 2.04835L62.0837 2.09048L62.1244 2.13382C63.2435 3.32618 63.8866 4.84599 63.9863 6.41967C64.0849 7.97627 63.6493 9.53835 62.7217 10.8417Z"></path></clipPath></defs><circle r=".9" cx="0" cy="0" stroke-width=".2" class="outer"></circle><circle r=".65" cx="0" cy="0" class="inner"></circle></svg>`);
var root_135 = /* @__PURE__ */ from_svg(`<svg width="12" height="12" class="icon-snooze" viewBox="0 0 48 47"><path d="M22.5 14h-20c-1.5 0-2 1.5-2 2.5S1 19 2.5 19h14L.7 41l-.1.2A3 3 0 0 0 0 43v2.5c0 1 .7 1.6 2 1.5h20.5c1.5 0 2-1.5 2-2.5s-.5-2.5-2-2.5h-14s12.7-17.6 15.4-22l.1-.1c.4-.6.5-1.2.5-1.9v-2.5c0-1.1-.6-1.5-2-1.5M46 0H31c-1.1 0-1.5 1.1-1.5 1.9s.4 1.9 1.5 1.9h10.6l-12 16.7v.1c-.3.4-.5.9-.5 1.4v1.9c0 .7.6 1.2 1.5 1H46c1.2 0 1.6-1 1.6-1.8s-.4-1.9-1.6-1.9H35.4S45.1 7.9 47.1 4.5c.3-.5.5-1 .5-1.5V1.1C47.6.3 47 0 46 0"></path></svg>`);
var root_136 = /* @__PURE__ */ from_svg(`<svg width="12" height="12" viewBox="-1 -1 2 2" class="icon-circle-progress" xmlns="http://www.w3.org/2000/svg"><defs><clipPath><path></path></clipPath></defs><circle r=".9" cx="0" cy="0" stroke-width=".2" class="outer"></circle><circle r=".65" cx="0" cy="0" class="inner"></circle></svg>`);
var root_126 = /* @__PURE__ */ from_html(`<!>  <td><!> <!></td>   <td><!> <div class="flex w-full items-center justify-end pr-1 text-right"><button type="button"><!> <span> </span></button></div></td> <td style="padding: 0;"></td>`, 1);
var root_125 = /* @__PURE__ */ from_html(`<tr class="group is-sub-category transition-colors duration-150"><td><div class="flex w-full min-w-0 items-center overflow-hidden"><div class="budget-table-cell-name w-full min-w-0"><div class="budget-table-cell-button budget-table-cell-edit-category user-data min-w-0 flex-1"><div class="budget-table-cell-edit-category-label"><button type="button" class="cursor-pointer truncate text-left hover:underline"> </button></div></div></div></div></td><!></tr>`);
var root_109 = /* @__PURE__ */ from_html(`<tr><td class="sticky-border-r-b sticky left-0 z-[30] cursor-pointer bg-ynab-sticky-group-cat px-4 py-1.5 align-middle text-sm font-bold text-[color:var(--labelHeading)] transition-colors duration-150 select-none group-hover:bg-ynab-sticky-group-cat-hover"><div class="flex w-full min-w-0 items-center space-x-2 overflow-hidden"><!> <div class="budget-table-cell-name flex w-full min-w-0 items-center justify-between"><div class="budget-table-cell-button budget-table-cell-edit-category user-data min-w-0 flex-1"><div class="budget-table-cell-edit-category-label"><button type="button" class="cursor-pointer truncate text-left hover:underline"> </button></div></div> <!></div></div></td><!></tr> <!>`, 1);
var root_138 = /* @__PURE__ */ from_html(`<div><div class="flex h-16 w-16 items-center justify-center rounded-2xl border border-rose-500/20 bg-rose-500/10"><!></div> <div class="space-y-2"><h1>Budget Data Unavailable</h1> <p> </p></div> <button class="cursor-pointer rounded-xl bg-cyan-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-cyan-500">Try Again</button></div>`);
var root_139 = /* @__PURE__ */ from_html(`<div class="flex flex-col items-center space-y-6 text-center"><div class="relative flex h-32 w-32 items-center justify-center"><svg class="absolute h-full w-full animate-[spin_30s_linear_infinite]" viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" stroke-width="1.5" stroke-dasharray="4 4" fill="none" class="transition-all duration-300"></circle></svg> <svg class="absolute h-[90%] w-[90%] animate-[spin_1.2s_cubic-bezier(0.4,0,0.2,1)_infinite]" viewBox="0 0 100 100"><path d="M 50 8 A 42 42 0 0 1 92 50" stroke="#00a2db" stroke-width="2.5" stroke-linecap="round" fill="none"></path></svg> <svg class="h-14 w-14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="7" y="5" width="8" height="2" rx="1" class="transition-colors duration-300" opacity="0.3"></rect><rect x="3" y="10" width="5" height="2" rx="1" class="transition-colors duration-300" opacity="0.3"></rect><rect x="10" y="10" width="3" height="2" rx="1" class="transition-colors duration-300" opacity="0.3"></rect><rect x="5" y="15" width="8" height="2" rx="1" class="transition-colors duration-300" opacity="0.3"></rect><path d="M 5,17 C 8,17 11,15 13,11 L 18,4" stroke="#00a2db" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path><path d="M 14,4 H 18 V 8" stroke="#00a2db" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg></div> <div class="space-y-1.5"><h1>Initializing Advanced Plan...</h1> <p><!></p></div></div>`);
var root_137 = /* @__PURE__ */ from_html(`<div><!></div>`);
var root_145 = /* @__PURE__ */ from_html(`<div class="flex animate-pulse flex-col items-center justify-center py-12 text-center select-none"><!> <p class="text-xs font-semibold text-[color:var(--labelSecondary)]">Loading transactions...</p></div>`);
var root_146 = /* @__PURE__ */ from_html(`<div class="flex flex-col items-center justify-center py-8 text-center select-none"><!> <p class="text-sm font-semibold text-[color:var(--labelSecondary)]">No Activity This Month</p></div>`);
var root_148 = /* @__PURE__ */ from_html(`<tr><td class="ynab-table-col user-data account-column"> </td><td class="ynab-table-col user-data date-column"> </td><td class="ynab-table-col user-data"> </td><td class="ynab-table-col user-data"> </td><td> <bdi>$</bdi> </td></tr>`);
var root_147 = /* @__PURE__ */ from_html(`<div class="ynab-table-wrapper"><table class="ynab-table ynab-table-5-col"><colgroup><col style="width: 20%;"/><col style="width: 20%;"/><col style="width: 20%;"/><col style="width: 20%;"/><col style="width: 20%;"/></colgroup><thead class="ynab-table-head"><tr class="ynab-table-row"><th class="ynab-table-col user-data">Account</th><th class="ynab-table-col user-data is-sorting">Date</th><th class="ynab-table-col user-data">Payee</th><th class="ynab-table-col user-data">Memo</th><th class="ynab-table-col user-data amount-column">Amount</th></tr></thead><tbody class="ynab-table-body"></tbody></table></div>`);
var root_149 = /* @__PURE__ */ from_svg(`<svg class="modal-arrow arrow-top" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M 0 100 L 50 0 L 100 100 L 0 100 Z"></path></svg>`);
var root_150 = /* @__PURE__ */ from_svg(`<svg class="modal-arrow arrow-bottom" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M 0 100 L 50 0 L 100 100 L 0 100 Z" transform="rotate(180 50 50)"></path></svg>`);
var root_144 = /* @__PURE__ */ from_html(`<div class="modal-overlay active ynab-u modal-popup modal-budget-activity" role="presentation"><div class="modal" role="dialog" aria-modal="true" tabindex="-1"><div class="modal-content"><div class="activity-header">Activity</div> <div class="activity-subheader"> </div> <!> <div class="modal-actions"><button class="ynab-button primary" type="button">Close</button></div></div> <!></div></div>`);
var root_151 = /* @__PURE__ */ from_html(`<div class="pointer-events-auto fixed inset-0 z-[9999] flex flex-col items-center justify-center"><div class="relative mb-4 h-14 w-14"><div class="absolute inset-0 rounded-full border-4"></div> <div class="absolute inset-0 animate-spin rounded-full border-4 border-t-indigo-500"></div></div> <div class="animate-pulse font-sans text-xs font-bold tracking-wider uppercase select-none">Applying Theme</div></div>`);
var root_152 = /* @__PURE__ */ from_html(`<div class="settings-modal-overlay"><div class="settings-modal-card flex w-full max-w-[420px] flex-col gap-5 rounded-2xl p-6"><div class="flex items-center justify-between border-b border-slate-800/40 pb-3"><span class="flex items-center gap-2 font-sans text-sm font-extrabold tracking-wider text-indigo-400 uppercase"><!> <span>Advanced Plan Settings</span></span> <button type="button" class="cursor-pointer rounded-lg border border-slate-800 p-1 text-slate-400 transition hover:bg-slate-800/40 hover:text-slate-200" style="min-width: unset; padding: 4px;"><!></button></div> <div class="flex flex-col gap-2"><span class="text-[12px] font-bold tracking-wider text-slate-400 uppercase">Ready to Assign Display</span> <div class="flex flex-col gap-2 select-none"><label class="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-800/50 bg-slate-900/10 p-2.5 transition hover:bg-slate-800/20"><input type="radio" name="rtaDisplay" value="both" class="cursor-pointer accent-indigo-500"/> <div class="flex flex-col"><span class="text-xs font-bold">Display Both</span> <span class="text-[11px] text-slate-400">Ready to Assign & Rollover RTA cards</span></div></label> <label class="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-800/50 bg-slate-900/10 p-2.5 transition hover:bg-slate-800/20"><input type="radio" name="rtaDisplay" value="rta-only" class="cursor-pointer accent-indigo-500"/> <div class="flex flex-col"><span class="text-xs font-bold">Display Only Ready to Assign</span> <span class="text-[11px] text-slate-400">Hides Rollover RTA card and popup details</span></div></label> <label class="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-800/50 bg-slate-900/10 p-2.5 transition hover:bg-slate-800/20"><input type="radio" name="rtaDisplay" value="rollover-only" class="cursor-pointer accent-indigo-500"/> <div class="flex flex-col"><span class="text-xs font-bold">Display Only Rollover RTA</span> <span class="text-[11px] text-slate-400">Hides Ready to Assign card and popup details</span></div></label></div></div> <div class="flex flex-col gap-2"><span class="text-[12px] font-bold tracking-wider text-slate-400 uppercase">Activity List Options</span> <div class="flex items-center justify-between rounded-lg border border-slate-800/50 bg-slate-900/10 p-2.5 select-none"><div class="flex flex-col gap-0.5"><span class="text-xs font-bold">Scheduled Transactions</span> <span class="text-[11px] text-slate-400">Include scheduled transactions in Activity</span></div> <label class="toggle-switch"><input type="checkbox"/> <span class="toggle-slider"></span></label></div> <div class="flex items-center justify-between rounded-lg border border-slate-800/50 bg-slate-900/10 p-2.5 select-none"><div class="flex flex-col gap-0.5"><span class="text-xs font-bold">Projection Horizon</span> <span class="text-[11px] text-slate-400">How far to project future scheduled occurrences</span></div> <select class="rounded border border-slate-800 bg-slate-950 px-2 py-1 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"><option>1 Month (Current Only)</option><option>2 Months</option><option>3 Months (Recommended)</option><option>6 Months</option><option>12 Months (1 Year)</option><option>Max Available</option></select></div></div> <div class="flex items-center justify-between pt-2 select-none"><a href="https://github.com/josh-gits-it/Multi-Month-for-YNAB" target="_blank" rel="noreferrer" class="flex cursor-pointer items-center gap-1 text-xs font-semibold text-indigo-400 hover:text-indigo-300"><!> <span>Help & Documentation</span></a></div></div></div>`);
var root_1 = /* @__PURE__ */ from_html(`<div style="display: grid; grid-template-rows: auto minmax(0, 1fr);" role="none"><div class="flex flex-col border-b border-slate-800/80 bg-ynab-bg-header-bar"><div class="flex flex-col justify-between gap-5 p-4.5 px-6 select-none lg:flex-row lg:items-center"><div class="flex max-w-3xl flex-1 items-center gap-4 lg:max-w-4xl"><div class="budget-header-item budget-header-calendar relative flex items-center gap-2" style="width: 176px; flex-shrink: 0;" data-month-picker-container=""><button class="budget-header-calendar-prev" aria-label="previous month budget" type="button"><svg class="ynab-new-icon" width="30" height="30"><use href="#icon_sprite_chevron_left_circle"></use></svg></button> <div class="budget-header-calendar-date" style="width: 104px; display: flex; justify-content: center;"><button class="budget-header-calendar-date-button" style="width: 100%; display: flex; justify-content: center; align-items: center; gap: 4px;" type="button"> <svg class="ynab-new-icon" width="12" height="12"><use href="#icon_sprite_caret_down"></use></svg></button></div> <button class="budget-header-calendar-next" aria-label="next month budget" type="button"><svg class="ynab-new-icon" width="30" height="30"><use href="#icon_sprite_chevron_right_circle"></use></svg></button> <!></div> <div style="width: 92px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; margin-right: 8px;"><button type="button" class="ynab-button secondary button budget-header-go-to-today w-full cursor-pointer text-center select-none" title="Jump to Current Month">Today</button></div> <div role="presentation" class="relative hidden h-10 flex-1 items-center rounded-xl px-4 text-xs transition-all duration-150 select-none sm:flex" style="background-color: var(--backgroundSecondary, rgba(0, 0, 0, 0.05)); border: 1px solid var(--separatorStandard, rgba(0, 0, 0, 0.1));"><!> <!></div></div> <div class="flex items-center justify-end gap-4" role="cell"><span class="undo-redo-container js-undo-redo-container flex items-center gap-1" style="display: inline-flex !important; align-items: center !important; gap: 4px !important;"><button class="ghost-button primary type-body undo-button" type="button" title="Undo last action (Ctrl+Z)"><svg class="ynab-new-icon" width="12" height="12"><use href="#icon_sprite_undo"></use></svg> Undo</button> <button class="ghost-button primary type-body redo-button" type="button" title="Redo action (Ctrl+Y)"><svg class="ynab-new-icon" width="12" height="12"><use href="#icon_sprite_redo"></use></svg> Redo</button> <button class="ghost-button primary type-body recent-moves-button" type="button" title="Recent Moves"><svg class="ynab-new-icon" width="12" height="12"><use href="#icon_sprite_clock_arrow_back"></use></svg> Recent Moves</button></span> <button type="button" class="ghost-button primary type-body settings-button" title="Settings" style="display: inline-flex !important; align-items: center !important; gap: 6px !important; cursor: pointer;"><!> Settings</button></div></div></div> <div class="relative h-full w-full overflow-hidden"><div style="overflow-anchor: none;" class="absolute inset-0 overflow-x-auto overflow-y-scroll"><div><table class="w-full table-fixed border-separate border-spacing-0 text-left"><colgroup><col/><!></colgroup><thead><tr class="bg-ynab-sticky-cat select-none"><th rowspan="2" class="sticky-border-r-b sticky top-0 left-0 z-40 bg-ynab-sticky-cat px-5 py-3.5 align-middle text-[12px] font-bold tracking-wider text-[color:var(--labelHeading)] uppercase select-none"><div class="flex w-full flex-col gap-2"><span class="text-left text-[12px] font-bold tracking-wider text-[color:var(--labelHeading)] uppercase">Categories</span> <div class="relative w-full font-normal text-slate-200 normal-case select-text"><!> <input type="text" placeholder="Filter categories..." style="border-color: var(--color-indigo-400, #818cf8);" class="w-full rounded-lg border bg-slate-900/50 py-1.5 pr-7 pl-8 text-[12px] placeholder-slate-500 transition focus:border-indigo-400 focus:outline-none"/> <!></div></div></th><!></tr><tr class="border-b border-slate-800 bg-ynab-bg-even-header text-[9px] font-bold text-slate-400 uppercase select-none"></tr></thead><tbody class="divide-y divide-slate-900/40"><!><!></tbody></table></div></div>  <div class="group/resize absolute top-0 bottom-0 z-40 flex w-2.5 cursor-col-resize items-center justify-center transition-all duration-150 select-none hover:bg-indigo-500/10 active:bg-indigo-500/30" title="Double-click to reset to default (260px)"><div class="h-full w-[1px] bg-slate-800/80 transition-colors group-hover/resize:bg-indigo-400/80 group-active/resize:bg-indigo-300"></div></div></div></div> <!> <!> <!> <!> <!> <!> <!> <!>`, 1);
function _page($$anchor, $$props) {
	push($$props, true);
	const $animatedMonthWidth = () => store_get(animatedMonthWidth, "$animatedMonthWidth", $$stores);
	const $animatedInspectorWidth = () => store_get(animatedInspectorWidth, "$animatedInspectorWidth", $$stores);
	const [$$stores, $$cleanup] = setup_stores();
	function autoResize(node, deps) {
		function resize() {
			requestAnimationFrame(() => {
				node.style.height = "auto";
				node.style.height = node.scrollHeight + "px";
			});
		}
		resize();
		node.addEventListener("input", resize);
		return {
			update(newDeps) {
				resize();
			},
			destroy() {
				node.removeEventListener("input", resize);
			}
		};
	}
	function handleWindowMousedownCapture(e) {
		if (!get(isEditingNote)) return;
		if (!e.target.closest(".inspector-notes")) {
			saveCategoryNote();
			set(isEditingNote, false);
		}
	}
	function safeNum(val) {
		if (typeof val === "number") return isNaN(val) ? 0 : val;
		if (typeof val === "string") {
			const parsed = parseFloat(val);
			return isNaN(parsed) ? 0 : parsed;
		}
		return 0;
	}
	function cleanPayeeName(payee) {
		if (!payee) return "";
		if (typeof payee === "object") return payee.userImportedPayee || payee.importedPayee || payee.payeeName || payee.name || String(payee);
		if (typeof payee === "string" && payee.trim().startsWith("{") && payee.trim().endsWith("}")) try {
			const parsed = JSON.parse(payee);
			return parsed.userImportedPayee || parsed.importedPayee || parsed.payeeName || payee;
		} catch (e) {
			return payee;
		}
		return String(payee);
	}
	function getProgressPiePath(percent) {
		const p = Math.max(0, Math.min(100, percent));
		if (p <= 0) return "M 0 0";
		if (p >= 100) return "M 1 0 A 1 1 0 1 1 -0.000001 -1 L 0 0";
		const theta = p / 100 * 2 * Math.PI;
		const x = Math.cos(theta);
		const y = Math.sin(theta);
		return `M 1 0 A 1 1 0 ${p > 50 ? 1 : 0} 1 ${x.toFixed(6)} ${y.toFixed(6)} L 0 0`;
	}
	let scrollTimeout;
	let lastProgrammaticScrollLeft = -1;
	let scrollAnimationId = null;
	function cancelScrollAnimation() {
		if (scrollAnimationId !== null) {
			cancelAnimationFrame(scrollAnimationId);
			scrollAnimationId = null;
			set(isTransitioningView, false);
		}
	}
	function animateScroll(container, target, duration = 400) {
		cancelScrollAnimation();
		const start = container.scrollLeft;
		const change = target - start;
		if (Math.abs(change) < 1) {
			container.scrollLeft = target;
			set(isTransitioningView, false);
			return;
		}
		const startTime = performance.now();
		function easeOutCubic(t) {
			return 1 - Math.pow(1 - t, 3);
		}
		function animate(currentTime) {
			const elapsed = currentTime - startTime;
			const progress = Math.min(elapsed / duration, 1);
			const currentPosition = start + change * easeOutCubic(progress);
			lastProgrammaticScrollLeft = currentPosition;
			container.scrollLeft = currentPosition;
			if (progress < 1) scrollAnimationId = requestAnimationFrame(animate);
			else {
				set(isTransitioningView, false);
				scrollAnimationId = null;
			}
		}
		scrollAnimationId = requestAnimationFrame(animate);
	}
	function getScrollLeftForMonth(monthStr, customInspectorWidth) {
		if (get(viewMonthsCount) === 1) return 0;
		if (!get(tableScrollContainer) || !monthStr) return 0;
		const idx = get(allMonths).indexOf(monthStr);
		if (idx === -1) return 0;
		const currentInspectorWidth = customInspectorWidth !== void 0 ? customInspectorWidth : get(activeInspectorWidth);
		const activeInspectorMonth = get(selectedCategoryIds).size > 0 && get(selectedMonth) ? customInspectorWidth !== void 0 ? get(selectedMonth) : get(inspectorMonth) : null;
		const inspectorIdx = activeInspectorMonth ? get(allMonths).indexOf(activeInspectorMonth) : -1;
		const left = get(categoryColumnWidth) + idx * $animatedMonthWidth() + (inspectorIdx !== -1 && inspectorIdx < idx ? currentInspectorWidth : 0);
		const visibleWidth = get(tableScrollContainer).clientWidth - get(categoryColumnWidth);
		const activeMonthInspectorWidth = activeInspectorMonth === monthStr ? currentInspectorWidth : 0;
		const hasInspector = activeMonthInspectorWidth > 0;
		let targetScroll;
		if (hasInspector && $animatedMonthWidth() + activeMonthInspectorWidth > visibleWidth) targetScroll = left + ($animatedMonthWidth() + activeMonthInspectorWidth) / 2 - get(tableScrollContainer).clientWidth / 2 - get(categoryColumnWidth) / 2;
		else if (!hasInspector && get(viewMonthsCount) === 2) targetScroll = left - $animatedMonthWidth() - get(categoryColumnWidth);
		else {
			targetScroll = left + $animatedMonthWidth() / 2 - get(tableScrollContainer).clientWidth / 2 - get(categoryColumnWidth) / 2;
			if (hasInspector) {
				const minScrollNeeded = left + $animatedMonthWidth() + activeMonthInspectorWidth - get(tableScrollContainer).clientWidth;
				if (targetScroll < minScrollNeeded) targetScroll = minScrollNeeded;
			}
		}
		return targetScroll;
	}
	function scrollToMonth(monthStr, behavior = "smooth") {
		if (!get(tableScrollContainer) || !monthStr) return;
		if (get(viewMonthsCount) === 1) {
			get(tableScrollContainer).scrollLeft = 0;
			return;
		}
		if (get(isMobileMode) && get(selectedCategoryIds).size > 0) return;
		set(isTransitioningView, true);
		if (scrollTimeout) clearTimeout(scrollTimeout);
		set(debouncedAnchorMonthStr, monthStr, true);
		const targetInspectorWidth = get(selectedCategoryIds).size > 0 && get(selectedMonth) ? get(maxInspectorWidth) : 0;
		const targetInspectorMonth = get(selectedCategoryIds).size > 0 && get(selectedMonth) ? get(selectedMonth) : null;
		const maxScroll = get(allMonths).length * $animatedMonthWidth() + get(categoryColumnWidth) + (targetInspectorMonth ? get(maxInspectorWidth) : 0) - get(tableScrollContainer).clientWidth;
		const targetScrollLeft = Math.max(0, Math.min(maxScroll, getScrollLeftForMonth(monthStr, targetInspectorWidth)));
		lastProgrammaticScrollLeft = targetScrollLeft;
		if (behavior === "smooth") animateScroll(get(tableScrollContainer), targetScrollLeft, 1e3);
		else {
			cancelScrollAnimation();
			set(isTransitioningView, true);
			tick().then(() => {
				if (get(tableScrollContainer)) {
					const freshTargetInspectorWidth = get(selectedCategoryIds).size > 0 && get(selectedMonth) ? get(maxInspectorWidth) : 0;
					const freshTargetInspectorMonth = get(selectedCategoryIds).size > 0 && get(selectedMonth) ? get(selectedMonth) : null;
					const freshMaxScroll = get(allMonths).length * $animatedMonthWidth() + get(categoryColumnWidth) + (freshTargetInspectorMonth ? get(maxInspectorWidth) : 0) - get(tableScrollContainer).clientWidth;
					const freshTargetScrollLeft = Math.max(0, Math.min(freshMaxScroll, getScrollLeftForMonth(monthStr, freshTargetInspectorWidth)));
					lastProgrammaticScrollLeft = freshTargetScrollLeft;
					get(tableScrollContainer).scrollLeft = freshTargetScrollLeft;
				}
				tick().then(() => {
					set(isTransitioningView, false);
				});
			});
		}
	}
	let categories = /* @__PURE__ */ user_derived(() => budgetRepository.categories);
	let groups = /* @__PURE__ */ user_derived(() => budgetRepository.groups);
	let monthlyBudgets = /* @__PURE__ */ user_derived(() => budgetRepository.monthlyBudgets);
	let syncQueue = /* @__PURE__ */ user_derived(() => budgetRepository.syncQueue);
	let monthlyBudgetedTotals = /* @__PURE__ */ user_derived(() => budgetRepository.monthlyBudgetedTotals);
	let monthlyOverspendingTotals = /* @__PURE__ */ user_derived(() => budgetRepository.monthlyOverspendingTotals);
	let monthlyMetadataList = /* @__PURE__ */ user_derived(() => budgetRepository.monthlyMetadataList);
	let uncategorizedTransactions = /* @__PURE__ */ user_derived(() => budgetRepository.uncategorizedTransactions);
	let uncategorizedMonthStats = /* @__PURE__ */ user_derived(() => {
		const stats = {};
		for (const m of get(allMonths)) stats[m] = {
			activity: 0,
			balance: 0
		};
		for (const tx of get(uncategorizedTransactions)) {
			if (!tx.date) continue;
			const month = tx.date.slice(0, 7) + "-01";
			if (stats[month]) stats[month].activity += tx.amount;
		}
		for (const m of get(allMonths)) stats[m].balance = stats[m].activity;
		return stats;
	});
	let showUncategorizedRow = /* @__PURE__ */ user_derived(() => {
		for (const m of get(visibleMonths)) if (Math.abs(get(uncategorizedMonthStats)[m]?.activity || 0) > .001) return true;
		return false;
	});
	let monthlyMetadataMap = /* @__PURE__ */ user_derived(() => {
		const map = /* @__PURE__ */ new Map();
		for (const item of get(monthlyMetadataList)) map.set(item.month, item);
		return map;
	});
	let scheduledCategoryMonthSums = /* @__PURE__ */ user_derived(() => {
		const sums = /* @__PURE__ */ new Map();
		if (!settingsService.enableScheduledInActivity) return sums;
		for (const tx of budgetRepository.scheduledTransactions) {
			if (!tx.category_id || !tx.date || tx.deleted || tx.is_deleted) continue;
			const month = tx.date.slice(0, 7) + "-01";
			const key = `${tx.category_id}_${month}`;
			sums.set(key, (sums.get(key) || 0) + tx.amount);
		}
		return sums;
	});
	let rawMonthlyBudgetsMap = /* @__PURE__ */ user_derived(() => {
		const map = /* @__PURE__ */ new Map();
		for (const b of get(monthlyBudgets)) map.set(`${b.category_id}_${b.month}`, b);
		return map;
	});
	let budgetLookupMap = /* @__PURE__ */ user_derived(() => {
		if (!settingsService.enableScheduledInActivity || get(scheduledCategoryMonthSums).size === 0) return get(rawMonthlyBudgetsMap);
		const map = new Map(get(rawMonthlyBudgetsMap));
		const sortedMonths = [...get(allMonths)].sort((a, b) => a.localeCompare(b));
		for (const c of get(categories)) {
			let prevRawBalance = 0;
			let prevAdj = 0;
			let isFirstMonth = true;
			for (const m of sortedMonths) {
				const key = `${c.category_id}_${m}`;
				const b = get(rawMonthlyBudgetsMap).get(key) || {
					category_id: c.category_id,
					month: m,
					budgeted: 0,
					activity: 0,
					balance: 0
				};
				const schedSum = get(scheduledCategoryMonthSums).get(key) || 0;
				let startDiff = 0;
				if (isFirstMonth) isFirstMonth = false;
				else startDiff = Math.max(0, prevRawBalance) - Math.max(0, prevRawBalance - prevAdj);
				const currentAdj = startDiff - schedSum;
				if (currentAdj !== 0 || schedSum !== 0) {
					const endingBalance = b.balance - currentAdj;
					map.set(key, {
						...b,
						activity: b.activity + schedSum,
						balance: endingBalance
					});
				}
				prevRawBalance = b.balance;
				prevAdj = currentAdj;
			}
		}
		return map;
	});
	let syncQueueLookupMap = /* @__PURE__ */ user_derived(() => {
		const map = /* @__PURE__ */ new Map();
		for (const item of get(syncQueue)) map.set(`${item.category_id}_${item.month}`, item.status);
		return map;
	});
	let activeRtaPopupMonth = /* @__PURE__ */ state(null);
	let rtaPopupShowTransactions = /* @__PURE__ */ state(false);
	let rtaPopupTransactions = /* @__PURE__ */ state(proxy([]));
	let rtaPopupLoading = /* @__PURE__ */ state(false);
	let collapsedGroups = proxy({});
	let isHiddenGroupLoading = /* @__PURE__ */ state(false);
	let isHiddenGroupLoaded = /* @__PURE__ */ state(false);
	let hiddenGroupTimeout = null;
	function isGroupCollapsed(groupId) {
		if (collapsedGroups[groupId] !== void 0) return collapsedGroups[groupId];
		return groupId === "hidden_group_virtual";
	}
	function getGroupCategories(groupId) {
		if (groupId === "hidden_group_virtual") {
			const hiddenGroupIds = new Set(get(groups).filter((g) => g.hidden && !g.deleted).map((g) => g.group_id));
			return get(categories).filter((c) => !c.deleted && (c.hidden || hiddenGroupIds.has(c.group_id)));
		}
		return get(categories).filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
	}
	function getVisibleCategories() {
		return get(categories).filter((c) => !c.deleted);
	}
	let searchQuery = /* @__PURE__ */ state("");
	let activeEditingCell = /* @__PURE__ */ state(null);
	let currentExpression = /* @__PURE__ */ state("");
	let selectedMonth = /* @__PURE__ */ state(null);
	let selectedCategoryIds = /* @__PURE__ */ state(proxy(/* @__PURE__ */ new Set()));
	let selectedGroupId = /* @__PURE__ */ state(null);
	let isAssigningInProgress = /* @__PURE__ */ state(false);
	let isTargetSectionOpen = /* @__PURE__ */ state(true);
	let isAutoAssignSectionOpen = /* @__PURE__ */ state(true);
	let currentTheme = /* @__PURE__ */ state("system");
	let showThemeMenu = /* @__PURE__ */ state(false);
	let isChangingTheme = /* @__PURE__ */ state(false);
	let targetThemeColor = /* @__PURE__ */ state("dark");
	let activeAssignModalMonth = /* @__PURE__ */ state(null);
	let activeNoteModalMonth = /* @__PURE__ */ state(null);
	let editingNoteText = /* @__PURE__ */ state("");
	let showSettingsModal = /* @__PURE__ */ state(false);
	let showRecentMovesModal = /* @__PURE__ */ state(false);
	user_effect(() => {
		if (typeof window !== "undefined") {
			window.budgetRepository = budgetRepository;
			window.syncManager = syncManager;
		}
		const savedTheme = localStorage.getItem("ynab-companion-theme");
		if (savedTheme) set(currentTheme, savedTheme, true);
	});
	user_effect(() => {
		localStorage.setItem("ynab-companion-theme", get(currentTheme));
		const applyTheme = (theme) => {
			const root = document.documentElement;
			root.classList.remove("light", "dark");
			let resolvedTheme;
			if (theme === "system") if (document.body && document.body.classList.contains("theme-dark")) resolvedTheme = "dark";
			else if (document.body && document.body.classList.contains("theme-light")) resolvedTheme = "light";
			else resolvedTheme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
			else resolvedTheme = theme;
			root.classList.add(resolvedTheme);
			root.setAttribute("data-theme", resolvedTheme);
			set(targetThemeColor, resolvedTheme, true);
		};
		applyTheme(get(currentTheme));
		if (get(currentTheme) === "system") {
			const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
			const handler = () => applyTheme("system");
			mediaQuery.addEventListener("change", handler);
			return () => mediaQuery.removeEventListener("change", handler);
		}
	});
	let tableWrapperHeight = /* @__PURE__ */ state(0);
	let tableWrapperWidth = /* @__PURE__ */ state(0);
	let tableScrollContainer = /* @__PURE__ */ state(null);
	let tableHeaderHeight = /* @__PURE__ */ state(150);
	let monthHeaderRowHeight = /* @__PURE__ */ state(146);
	let immediateIncomeId = /* @__PURE__ */ state("");
	let deferredIncomeId = /* @__PURE__ */ state("");
	let incomeCategoryIds = /* @__PURE__ */ user_derived(() => [get(immediateIncomeId), get(deferredIncomeId)].filter(Boolean));
	user_effect(() => {
		set(immediateIncomeId, localStorage.getItem("ynab_immediate_income_category_id") || "", true);
		set(deferredIncomeId, localStorage.getItem("ynab_deferred_income_category_id") || "", true);
	});
	const today = /* @__PURE__ */ new Date();
	const currentMonthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-01`;
	function getInitialMonthFromUrl() {
		if (typeof window === "undefined") return null;
		const match = window.location.pathname.match(/\/budget\/(\d{4})(\d{2})/i);
		if (match) {
			const year = parseInt(match[1], 10);
			const month = parseInt(match[2], 10);
			if (year >= 2e3 && year <= 2100 && month >= 1 && month <= 12) return `${match[1]}-${match[2]}-01`;
		}
		return null;
	}
	let allMonths = /* @__PURE__ */ user_derived(() => budgetRepository.allMonths);
	let isInitialLoading = /* @__PURE__ */ state(true);
	let showMonthPicker = /* @__PURE__ */ state(false);
	let pickerYear = /* @__PURE__ */ state(2026);
	let minPickerYear = /* @__PURE__ */ user_derived(() => get(allMonths).length > 0 ? parseInt(get(allMonths)[0].split("-")[0]) : (/* @__PURE__ */ new Date()).getFullYear());
	let maxPickerYear = /* @__PURE__ */ user_derived(() => get(allMonths).length > 0 ? parseInt(get(allMonths)[get(allMonths).length - 1].split("-")[0]) : (/* @__PURE__ */ new Date()).getFullYear());
	function toggleMonthPicker() {
		if (get(showMonthPicker)) set(showMonthPicker, false);
		else {
			if (get(anchorMonthStr)) {
				const y = parseInt(get(anchorMonthStr).split("-")[0]);
				if (!isNaN(y)) set(pickerYear, y, true);
			} else set(pickerYear, (/* @__PURE__ */ new Date()).getFullYear(), true);
			set(showMonthPicker, true);
		}
	}
	function prevPickerYear() {
		if (get(pickerYear) > get(minPickerYear)) set(pickerYear, get(pickerYear) - 1);
	}
	function nextPickerYear() {
		if (get(pickerYear) < get(maxPickerYear)) set(pickerYear, get(pickerYear) + 1);
	}
	let emberSyncStatus = /* @__PURE__ */ state(proxy(emberSync.status));
	let emberSyncError = /* @__PURE__ */ state(proxy(emberSync.errorMessage));
	emberSync.onStatusChange = (status, errorMsg) => {
		set(emberSyncStatus, status, true);
		set(emberSyncError, errorMsg, true);
	};
	user_effect(() => {
		if (!(get(categories).length > 0 && get(groups).length > 0 && get(allMonths).length > 0)) {
			set(isInitialLoading, true);
			set(hasAutoAligned, false);
			return;
		}
		if (budgetRepository.isEmberSyncMode) {
			const targetMonths = get(requiredLoadingMonths).length > 0 ? get(requiredLoadingMonths) : [currentMonthStr];
			const hasRequiredMonths = targetMonths.length > 0 && targetMonths.every((m) => get(monthlyMetadataMap).has(m) || budgetRepository.monthlyBudgets.some((b) => b.month === m));
			const isDone = emberSync.isInitialBackfillComplete || hasRequiredMonths && (get(monthlyMetadataMap).size > 0 || budgetRepository.monthlyBudgets.length > 0);
			if (get(emberSyncStatus) === "ready" && isDone) set(isInitialLoading, false);
			else if (get(categories).length > 0 && get(groups).length > 0 && budgetRepository.monthlyBudgets.length > 0) set(isInitialLoading, false);
			else {
				set(isInitialLoading, true);
				set(hasAutoAligned, false);
			}
		} else if (syncManager.isInitialSyncComplete) set(isInitialLoading, false);
		else {
			set(isInitialLoading, true);
			set(hasAutoAligned, false);
		}
		if (budgetRepository.isEmberSyncMode && get(emberSyncStatus) === "error") set(isInitialLoading, false);
	});
	let categoryColumnWidth = /* @__PURE__ */ state(260);
	const minCategoryColWidth = 180;
	let maxCategoryColWidth = /* @__PURE__ */ user_derived(() => Math.max(260, Math.min(520, get(tableWrapperWidth) / 3)));
	user_effect(() => {
		const stored = localStorage.getItem("ynab_category_column_width");
		if (stored) {
			const parsed = parseInt(stored, 10);
			if (!isNaN(parsed) && parsed >= minCategoryColWidth) set(categoryColumnWidth, Math.min(parsed, get(maxCategoryColWidth)), true);
		}
	});
	user_effect(() => {
		localStorage.setItem("ynab_category_column_width", get(categoryColumnWidth).toString());
	});
	user_effect(() => {
		if (get(categoryColumnWidth) > get(maxCategoryColWidth)) set(categoryColumnWidth, get(maxCategoryColWidth), true);
	});
	let isResizingCategoryCol = /* @__PURE__ */ state(false);
	function handleCategoryResizeStart(e) {
		e.preventDefault();
		e.stopPropagation();
		set(isResizingCategoryCol, true);
		const startX = e.clientX;
		const startWidth = get(categoryColumnWidth);
		function onMouseMove(moveEvent) {
			const deltaX = moveEvent.clientX - startX;
			set(categoryColumnWidth, Math.max(minCategoryColWidth, Math.min(startWidth + deltaX, get(maxCategoryColWidth))), true);
		}
		function onMouseUp() {
			set(isResizingCategoryCol, false);
			window.removeEventListener("mousemove", onMouseMove);
			window.removeEventListener("mouseup", onMouseUp);
		}
		window.addEventListener("mousemove", onMouseMove);
		window.addEventListener("mouseup", onMouseUp);
	}
	function handleCategoryResizeTouchStart(e) {
		if (e.touches.length !== 1) return;
		e.preventDefault();
		e.stopPropagation();
		set(isResizingCategoryCol, true);
		const startX = e.touches[0].clientX;
		const startWidth = get(categoryColumnWidth);
		function onTouchMove(moveEvent) {
			if (moveEvent.touches.length !== 1) return;
			const deltaX = moveEvent.touches[0].clientX - startX;
			set(categoryColumnWidth, Math.max(minCategoryColWidth, Math.min(startWidth + deltaX, get(maxCategoryColWidth))), true);
		}
		function onTouchEnd() {
			set(isResizingCategoryCol, false);
			window.removeEventListener("touchmove", onTouchMove);
			window.removeEventListener("touchend", onTouchEnd);
		}
		window.addEventListener("touchmove", onTouchMove, { passive: false });
		window.addEventListener("touchend", onTouchEnd);
	}
	let viewMonthsCount = /* @__PURE__ */ user_derived(() => {
		if (get(tableWrapperWidth) === 0) return 6;
		const available = get(tableWrapperWidth) - get(categoryColumnWidth);
		const calculated = Math.floor(available / 360);
		return Math.max(1, Math.min(6, calculated));
	});
	let anchorMonthStr = /* @__PURE__ */ state(proxy(getInitialMonthFromUrl() || currentMonthStr));
	let isTransitioningView = /* @__PURE__ */ state(false);
	let isLayoutReflowing = /* @__PURE__ */ state(false);
	let isInspectorLoading = /* @__PURE__ */ state(false);
	let hasAutoAligned = /* @__PURE__ */ state(false);
	let sliderValue = /* @__PURE__ */ user_derived(() => get(allMonths).indexOf(get(anchorMonthStr)));
	let inspectorMonth = /* @__PURE__ */ state(null);
	let inspectorCategoryIds = /* @__PURE__ */ state(proxy(/* @__PURE__ */ new Set()));
	let inspectorGroupId = /* @__PURE__ */ state(null);
	let isTargetEditMode = /* @__PURE__ */ state(false);
	let targetFrequency = /* @__PURE__ */ state("monthly");
	let targetFormAmount = /* @__PURE__ */ state("");
	let targetFormDayOfWeek = /* @__PURE__ */ state(6);
	let targetFormDayOfMonth = /* @__PURE__ */ state(null);
	let targetFormDate = /* @__PURE__ */ state("");
	let targetFormBehavior = /* @__PURE__ */ state("refill");
	let targetFormRepeat = /* @__PURE__ */ state(true);
	let targetFormCadenceFreq = /* @__PURE__ */ state(1);
	let targetFormCadenceUnit = /* @__PURE__ */ state(1);
	let targetFormCreationMonth = /* @__PURE__ */ state(null);
	let targetOriginalCreationMonth = /* @__PURE__ */ state(null);
	let isAvailableBalanceSectionOpen = /* @__PURE__ */ state(true);
	let isEditingNote = /* @__PURE__ */ state(false);
	let isMouseOverNotesCard = /* @__PURE__ */ state(false);
	let editingNoteValue = /* @__PURE__ */ state("");
	let activeDraftCategoryId = /* @__PURE__ */ state("");
	const selectedCategory = /* @__PURE__ */ user_derived(() => {
		if (get(inspectorCategoryIds).size !== 1) return null;
		const selId = Array.from(get(inspectorCategoryIds))[0];
		return get(categories).find((c) => c.category_id === selId) || null;
	});
	user_effect(() => {
		if (get(selectedCategory)) {
			const selId = get(selectedCategory).category_id;
			if (get(activeDraftCategoryId) !== selId) {
				set(editingNoteValue, parseCategoryNote(get(selectedCategory).note).userNote, true);
				set(activeDraftCategoryId, selId, true);
				set(isTargetEditMode, false);
			}
		} else {
			set(editingNoteValue, "");
			set(activeDraftCategoryId, "");
			set(isTargetEditMode, false);
		}
	});
	async function saveCategoryNote() {
		if (!get(selectedCategory)) return;
		const catName = get(selectedCategory).name;
		const catId = get(selectedCategory).category_id;
		const parsed = parseCategoryNote(get(selectedCategory).note);
		const combinedNote = formatCategoryNote(get(editingNoteValue), parsed.settings);
		await syncManager.updateNote(catId, combinedNote.trim() || null, catName);
	}
	async function saveMonthNote(monthStr) {
		const noteVal = get(editingNoteText).trim() || null;
		set(activeNoteModalMonth, null);
		await syncManager.updateMonthNote(monthStr, noteVal);
	}
	let cashSpending = /* @__PURE__ */ user_derived(() => {
		if (get(inspectorCategoryIds).size !== 1 || !get(inspectorMonth)) return 0;
		const selId = Array.from(get(inspectorCategoryIds))[0];
		const budgetForMonth = get(budgetLookupMap).get(`${selId}_${get(inspectorMonth)}`);
		if (!budgetForMonth) return 0;
		if (budgetForMonth.cash_outflows !== void 0 && budgetForMonth.cash_outflows !== null) return budgetForMonth.cash_outflows;
		return budgetForMonth.activity;
	});
	let creditSpending = /* @__PURE__ */ user_derived(() => {
		if (get(inspectorCategoryIds).size !== 1 || !get(inspectorMonth)) return 0;
		const selId = Array.from(get(inspectorCategoryIds))[0];
		const budgetForMonth = get(budgetLookupMap).get(`${selId}_${get(inspectorMonth)}`);
		if (!budgetForMonth) return 0;
		if (budgetForMonth.credit_outflows !== void 0 && budgetForMonth.credit_outflows !== null) return budgetForMonth.credit_outflows;
		return 0;
	});
	let upcomingTransactionsForCategory = /* @__PURE__ */ user_derived(() => {
		if (get(inspectorCategoryIds).size !== 1 || !get(inspectorMonth)) return [];
		const selId = Array.from(get(inspectorCategoryIds))[0];
		const monthPrefix = get(inspectorMonth).slice(0, 7);
		return budgetRepository.scheduledTransactions.filter((tx) => !tx.deleted && !tx.is_deleted && tx.category_id === selId && tx.date && tx.date.startsWith(monthPrefix));
	});
	let upcomingTotal = /* @__PURE__ */ user_derived(() => get(upcomingTransactionsForCategory).reduce((sum, tx) => sum + (tx.amount || 0), 0));
	let upcomingCount = /* @__PURE__ */ user_derived(() => get(upcomingTransactionsForCategory).length);
	function normalizeDateToYMD(dStr) {
		if (!dStr) return "";
		const clean = dStr.trim();
		if (clean.length >= 10) return clean.slice(0, 10);
		if (clean.length === 7 && clean.includes("-")) return `${clean}-01`;
		return clean;
	}
	function openEditTargetMode(status) {
		const targetStatus = status || get(selectedTargetStatus);
		const category = targetStatus?.category || get(selectedCategory);
		if (!(targetStatus ? targetStatus.hasTarget : !!(category && category.goal_type))) {
			set(targetFrequency, "monthly");
			set(targetFormAmount, "");
			set(targetFormDayOfWeek, 6);
			set(targetFormDayOfMonth, null);
			set(targetFormDate, "");
			set(targetFormBehavior, "refill");
			set(targetFormRepeat, true);
			set(targetFormCadenceFreq, 1);
			set(targetFormCadenceUnit, 1);
			set(targetFormCreationMonth, null);
			set(targetOriginalCreationMonth, null);
		} else {
			const rawCreatedOn = targetStatus?.goal_created_on || targetStatus?.goal_creation_month || category?.goal_created_on || category?.goal_creation_month;
			set(targetOriginalCreationMonth, rawCreatedOn ? String(rawCreatedOn).slice(0, 7) : null, true);
			set(targetFormCreationMonth, get(targetOriginalCreationMonth), true);
			const targetVal = targetStatus?.goal_target ?? category?.goal_target;
			set(targetFormAmount, targetVal != null && !isNaN(targetVal) ? formatCurrency(targetVal) : "", true);
			const cadence = targetStatus?.goal_cadence ?? category?.goal_cadence;
			const cadenceFreq = targetStatus?.goal_cadence_frequency ?? category?.goal_cadence_frequency ?? 1;
			const goalType = targetStatus?.goal_type ?? category?.goal_type;
			const targetMonth = normalizeDateToYMD(targetStatus?.goal_target_month || targetStatus?.raw_goal_target_month || category?.goal_target_month);
			const goalDay = targetStatus?.goal_day ?? category?.goal_day;
			const needsWhole = !!(targetStatus?.goal_needs_whole_amount ?? category?.goal_needs_whole_amount);
			if (cadence === 2) {
				set(targetFrequency, "weekly");
				set(targetFormDayOfWeek, typeof goalDay === "number" && goalDay >= 0 && goalDay <= 6 ? goalDay : 6, true);
				set(targetFormBehavior, needsWhole ? "set_aside" : "refill", true);
			} else if (cadence === 12 || cadence === 13 && cadenceFreq === 1 || targetMonth && (cadence === null || cadence === void 0 || cadence === 12) && goalType !== "TB" && goalType !== "MF") {
				set(targetFrequency, "yearly");
				set(targetFormDate, targetMonth || "", true);
				if (!get(targetFormDate)) {
					const [y, m] = (get(inspectorMonth) || currentMonthStr || getTodayDateStr().slice(0, 7)).split("-").map(Number);
					set(targetFormDate, `${isNaN(y) ? (/* @__PURE__ */ new Date()).getFullYear() + 1 : y + 1}-${String(isNaN(m) ? 1 : m).padStart(2, "0")}-01`);
				}
				if (goalType === "TBD") set(targetFormBehavior, "balance");
				else if (needsWhole) set(targetFormBehavior, "set_aside");
				else set(targetFormBehavior, "refill");
			} else if (cadence === 0 || cadence && cadence >= 3) {
				set(targetFrequency, "custom");
				set(targetFormDate, targetMonth || "", true);
				if (!get(targetFormDate)) {
					const [y, m] = (get(inspectorMonth) || currentMonthStr || getTodayDateStr().slice(0, 7)).split("-").map(Number);
					set(targetFormDate, `${isNaN(y) ? (/* @__PURE__ */ new Date()).getFullYear() : y}-${String(isNaN(m) ? 1 : m).padStart(2, "0")}-01`);
				}
				if (goalType === "TBD") set(targetFormBehavior, "balance");
				else if (needsWhole) set(targetFormBehavior, "set_aside");
				else set(targetFormBehavior, "refill");
				if (cadence === 0) {
					set(targetFormRepeat, false);
					set(targetFormCadenceUnit, 1);
					set(targetFormCadenceFreq, 1);
				} else if (cadence === 13) {
					set(targetFormRepeat, true);
					set(targetFormCadenceUnit, 2);
					set(targetFormCadenceFreq, cadenceFreq > 1 ? cadenceFreq : 1, true);
				} else {
					set(targetFormRepeat, true);
					set(targetFormCadenceUnit, 1);
					set(targetFormCadenceFreq, Math.max(1, cadence - 2), true);
				}
			} else {
				set(targetFrequency, "monthly");
				set(targetFormDayOfMonth, typeof goalDay === "number" ? goalDay : null, true);
				if (goalType === "TB") set(targetFormBehavior, "balance");
				else if (goalType === "MF") set(targetFormBehavior, "set_aside");
				else set(targetFormBehavior, needsWhole ? "set_aside" : "refill", true);
			}
		}
		set(isTargetEditMode, true);
	}
	function setTargetFrequency(freq) {
		set(targetFrequency, freq, true);
		if (freq === "yearly") {
			if (!get(targetFormDate)) {
				const existingDate = normalizeDateToYMD(get(selectedTargetStatus)?.goal_target_month || get(selectedTargetStatus)?.raw_goal_target_month || get(selectedCategory)?.goal_target_month);
				if (existingDate) set(targetFormDate, existingDate, true);
				else {
					const [y, m] = (get(inspectorMonth) || currentMonthStr || getTodayDateStr().slice(0, 7)).split("-").map(Number);
					set(targetFormDate, `${isNaN(y) ? (/* @__PURE__ */ new Date()).getFullYear() + 1 : y + 1}-${String(isNaN(m) ? 1 : m).padStart(2, "0")}-01`);
				}
			}
		} else if (freq === "custom") {
			if (!get(targetFormDate)) {
				const existingDate = normalizeDateToYMD(get(selectedTargetStatus)?.goal_target_month || get(selectedTargetStatus)?.raw_goal_target_month || get(selectedCategory)?.goal_target_month);
				if (existingDate) set(targetFormDate, existingDate, true);
				else {
					const [y, m] = (get(inspectorMonth) || currentMonthStr || getTodayDateStr().slice(0, 7)).split("-").map(Number);
					set(targetFormDate, `${isNaN(y) ? (/* @__PURE__ */ new Date()).getFullYear() : y}-${String(isNaN(m) ? 1 : m).padStart(2, "0")}-01`);
				}
			}
		} else if (freq === "weekly") {
			if (get(targetFormDayOfWeek) === void 0 || get(targetFormDayOfWeek) === null) set(targetFormDayOfWeek, get(selectedCategory)?.goal_day ?? 6, true);
			if (get(targetFormBehavior) === "balance") set(targetFormBehavior, "refill");
		} else if (freq === "monthly") {
			if (get(targetFormDayOfMonth) === void 0) set(targetFormDayOfMonth, get(selectedCategory)?.goal_day ?? null, true);
		}
	}
	function parseTargetAmount(val) {
		if (!val) return 0;
		const clean = val.replace(/,/g, "").trim();
		const mathVal = evaluateMathExpression(clean);
		if (mathVal !== null && !isNaN(mathVal)) return mathVal;
		const num = parseFloat(clean);
		return !isNaN(num) ? num : 0;
	}
	function handleTargetAmountInput(e) {
		set(targetFormAmount, e.currentTarget.value.replace(/[^0-9.,+\-*/() ]/g, ""), true);
	}
	function handleTargetAmountBlur() {
		if (!get(targetFormAmount).trim()) return;
		const num = parseTargetAmount(get(targetFormAmount));
		if (!isNaN(num) && num >= 0) set(targetFormAmount, formatCurrency(num), true);
	}
	function handleTargetAmountKeyDown(e) {
		if (e.key === "Enter") {
			e.preventDefault();
			handleTargetAmountBlur();
			e.currentTarget?.blur();
		}
	}
	async function saveTarget() {
		if (get(inspectorCategoryIds).size !== 1) return;
		const categoryId = Array.from(get(inspectorCategoryIds))[0];
		const category = get(categories).find((c) => c.category_id === categoryId);
		if (!category) return;
		const amount = parseTargetAmount(get(targetFormAmount));
		if (isNaN(amount) || amount < 0) return;
		let goalType = null;
		let goalTargetMonth = null;
		let goalNeedsWholeAmount = false;
		let goalCadence = null;
		let goalCadenceFrequency = null;
		let goalDay = null;
		const normalizedTargetDate = get(targetFormDate) ? normalizeDateToYMD(get(targetFormDate)) : null;
		if (get(targetFrequency) === "weekly") {
			goalType = "NEED";
			goalCadence = 2;
			goalCadenceFrequency = 1;
			goalDay = get(targetFormDayOfWeek);
			goalNeedsWholeAmount = get(targetFormBehavior) === "set_aside";
		} else if (get(targetFrequency) === "monthly") {
			goalCadence = 1;
			goalCadenceFrequency = 1;
			goalDay = get(targetFormDayOfMonth);
			if (get(targetFormBehavior) === "balance") {
				goalType = "TB";
				goalNeedsWholeAmount = false;
			} else if (get(targetFormBehavior) === "set_aside") {
				goalType = "NEED";
				goalNeedsWholeAmount = true;
			} else {
				goalType = "NEED";
				goalNeedsWholeAmount = false;
			}
		} else if (get(targetFrequency) === "yearly") {
			goalCadence = 12;
			goalCadenceFrequency = 1;
			goalTargetMonth = normalizedTargetDate;
			if (get(targetFormBehavior) === "balance") {
				goalType = "TBD";
				goalNeedsWholeAmount = false;
			} else if (get(targetFormBehavior) === "set_aside") {
				goalType = "NEED";
				goalNeedsWholeAmount = true;
			} else {
				goalType = "NEED";
				goalNeedsWholeAmount = false;
			}
		} else if (get(targetFrequency) === "custom") {
			goalTargetMonth = normalizedTargetDate;
			if (get(targetFormBehavior) === "balance") {
				goalType = "TBD";
				goalNeedsWholeAmount = false;
			} else if (get(targetFormBehavior) === "set_aside") {
				goalType = "NEED";
				goalNeedsWholeAmount = true;
			} else {
				goalType = "NEED";
				goalNeedsWholeAmount = false;
			}
			if (get(targetFormRepeat)) if (get(targetFormCadenceUnit) === 2) {
				goalCadence = 13;
				goalCadenceFrequency = get(targetFormCadenceFreq);
			} else {
				goalCadence = get(targetFormCadenceFreq) + 2;
				goalCadenceFrequency = get(targetFormCadenceFreq);
			}
			else {
				goalCadence = 0;
				goalCadenceFrequency = null;
			}
		}
		const effectiveMonth = get(inspectorMonth) ? get(inspectorMonth).length === 7 ? `${get(inspectorMonth)}-01` : get(inspectorMonth) : currentMonthStr.length === 7 ? `${currentMonthStr}-01` : currentMonthStr;
		const createdOn = get(targetFormCreationMonth) ? get(targetFormCreationMonth).length === 7 ? `${get(targetFormCreationMonth)}-01` : get(targetFormCreationMonth) : category.goal_created_on || category.goal_creation_month || effectiveMonth;
		await syncManager.updateTarget(categoryId, goalType, amount, goalTargetMonth, goalNeedsWholeAmount, goalCadence, goalCadenceFrequency, goalDay, category.name, createdOn);
		set(isTargetEditMode, false);
	}
	async function deleteTarget() {
		if (get(inspectorCategoryIds).size !== 1) return;
		const categoryId = Array.from(get(inspectorCategoryIds))[0];
		const category = get(categories).find((c) => c.category_id === categoryId);
		if (!category) return;
		await syncManager.updateTarget(categoryId, null, null, null, null, null, null, null, category.name, null);
		set(isTargetEditMode, false);
	}
	async function toggleSnooze(event) {
		if (event) event.preventDefault();
		if (get(inspectorCategoryIds).size !== 1 || !get(inspectorMonth)) return;
		if (!(get(inspectorMonth).slice(0, 7) === currentMonthStr.slice(0, 7))) return;
		const categoryId = Array.from(get(inspectorCategoryIds))[0];
		const category = get(categories).find((c) => c.category_id === categoryId);
		if (!category) return;
		const currentlySnoozed = !!get(rawMonthlyBudgetsMap).get(`${categoryId}_${get(inspectorMonth)}`)?.goal_snoozed_at;
		await syncManager.snoozeTarget(categoryId, get(inspectorMonth), !currentlySnoozed, category.name);
	}
	function handleGroupNoteKeyDown(e) {
		if (e.key === "Enter" && !e.shiftKey) {
			e.preventDefault();
			saveGroupSettings(get(inspectorGroupId), { note: get(groupNoteText) });
			const textarea = e.currentTarget;
			if (textarea) textarea.blur();
		}
	}
	const animatedInspectorWidth = tweened(0, {
		duration: 1e3,
		easing: cubicOut
	});
	const animatedMonthWidth = tweened(350, {
		duration: 300,
		easing: cubicInOut
	});
	let maxInspectorWidth = /* @__PURE__ */ user_derived(() => get(tableWrapperWidth) < 1280 ? Math.max(300, (get(tableWrapperWidth) - get(categoryColumnWidth)) / 2) : 360);
	let targetInspectorWidth = /* @__PURE__ */ user_derived(() => get(selectedCategoryIds).size > 0 && get(selectedMonth) ? get(maxInspectorWidth) : 0);
	let isMobileMode = /* @__PURE__ */ user_derived(() => (get(viewMonthsCount) === 1 || get(tableWrapperWidth) < 1280) && ((get(selectedCategoryIds).size > 0 || get(selectedGroupId) !== null) && get(selectedMonth) || $animatedInspectorWidth() > 0));
	let activeInspectorWidth = /* @__PURE__ */ user_derived(() => get(isMobileMode) ? get(targetInspectorWidth) : $animatedInspectorWidth());
	let targetMonthWidth = /* @__PURE__ */ user_derived(() => get(tableWrapperWidth) < 1280 ? get(targetInspectorWidth) > 0 ? Math.max(300, get(tableWrapperWidth) - get(categoryColumnWidth) - get(targetInspectorWidth)) : Math.max(360, (get(tableWrapperWidth) - get(categoryColumnWidth)) / get(viewMonthsCount)) : Math.max(360, (get(tableWrapperWidth) - get(categoryColumnWidth)) / get(viewMonthsCount)));
	user_effect(() => {
		animatedMonthWidth.set(get(targetMonthWidth), { duration: get(isMobileMode) || get(isTransitioningView) || get(isLayoutReflowing) ? 0 : 300 });
	});
	let lastWrapperWidth = 0;
	user_effect(() => {
		const currentWidth = get(tableWrapperWidth);
		if (currentWidth > 0 && currentWidth !== lastWrapperWidth) {
			lastWrapperWidth = currentWidth;
			set(isLayoutReflowing, true);
			tick().then(() => {
				if (get(anchorMonthStr)) scrollToMonth(get(anchorMonthStr), "auto");
				tick().then(() => {
					set(isLayoutReflowing, false);
				});
			});
		}
	});
	let isSlidingClosed = /* @__PURE__ */ state(false);
	let scrollDirection = /* @__PURE__ */ state("right");
	let startScrollLeft = /* @__PURE__ */ state(0);
	let lastKnownScrollLeft = /* @__PURE__ */ state(0);
	let lastKnownScrollTop = 0;
	let accumulatedDeltaX = /* @__PURE__ */ state(0);
	let lastKnownClientWidth = 0;
	let lastKnownClientHeight = 0;
	let lastActiveInspectorMonth = /* @__PURE__ */ state(null);
	user_effect(() => {
		if (get(selectedMonth)) set(lastActiveInspectorMonth, get(selectedMonth), true);
	});
	let debouncedAnchorMonthStr = /* @__PURE__ */ state(proxy(untrack(() => get(anchorMonthStr))));
	let scrollDebounceTimeout = null;
	let isUserScrolling = /* @__PURE__ */ state(false);
	let snapTimeout = null;
	user_effect(() => {
		const currentAnchor = get(anchorMonthStr);
		if (!currentAnchor) return;
		if (get(isTransitioningView) || get(isSlidingClosed) || lastProgrammaticScrollLeft !== -1 || get(viewMonthsCount) === 1) {
			if (scrollDebounceTimeout) clearTimeout(scrollDebounceTimeout);
			set(debouncedAnchorMonthStr, currentAnchor, true);
		} else {
			if (scrollDebounceTimeout) clearTimeout(scrollDebounceTimeout);
			scrollDebounceTimeout = setTimeout(() => {
				untrack(() => {
					set(debouncedAnchorMonthStr, currentAnchor, true);
				});
			}, 200);
		}
	});
	function snapToClosestMonth() {
		if (get(viewMonthsCount) === 1 || !get(tableScrollContainer)) return;
		if (get(isUserScrolling) || get(isTransitioningView) || get(isSlidingClosed)) return;
		const currentScroll = get(tableScrollContainer).scrollLeft;
		let closestMonth = get(allMonths)[0];
		let minDiff = Infinity;
		for (const month of get(allMonths)) {
			const target = getScrollLeftForMonth(month);
			const diff = Math.abs(currentScroll - target);
			if (diff < minDiff) {
				minDiff = diff;
				closestMonth = month;
			}
		}
		const finalTarget = getScrollLeftForMonth(closestMonth);
		if (Math.abs(currentScroll - finalTarget) > 2) {
			set(isTransitioningView, true);
			animateScroll(get(tableScrollContainer), finalTarget, 800);
		}
	}
	function handleScrollEnd() {
		set(isUserScrolling, false);
		if (scrollDebounceTimeout) clearTimeout(scrollDebounceTimeout);
		set(debouncedAnchorMonthStr, get(anchorMonthStr), true);
		if (snapTimeout) clearTimeout(snapTimeout);
		snapTimeout = setTimeout(() => {
			snapToClosestMonth();
		}, 500);
	}
	user_effect(() => {
		if ((get(isMobileMode) || get(viewMonthsCount) === 1) && get(anchorMonthStr) && get(selectedMonth) && get(selectedMonth) !== get(anchorMonthStr)) set(selectedMonth, get(anchorMonthStr), true);
	});
	user_effect(() => {
		$animatedMonthWidth();
		untrack(() => {
			const activeMonth = get(anchorMonthStr);
			if (activeMonth && get(tableScrollContainer) && !get(isTransitioningView) && !get(isSlidingClosed) && !get(isMobileMode)) get(tableScrollContainer).scrollLeft = getScrollLeftForMonth(activeMonth);
		});
	});
	user_effect(() => {
		if (get(isMobileMode) && get(tableScrollContainer) && get(lastActiveInspectorMonth)) {
			lastProgrammaticScrollLeft = 0;
			get(tableScrollContainer).scrollLeft = 0;
		}
	});
	user_effect(() => {
		if (get(isSlidingClosed) && get(tableScrollContainer)) {
			const w = $animatedInspectorWidth();
			if (get(scrollDirection) === "left") {
				const target = get(startScrollLeft) - (get(maxInspectorWidth) - w);
				lastProgrammaticScrollLeft = target;
				get(tableScrollContainer).scrollLeft = target;
			} else {
				lastProgrammaticScrollLeft = get(startScrollLeft);
				get(tableScrollContainer).scrollLeft = get(startScrollLeft);
			}
		}
	});
	user_effect(() => {
		const isVisible = (get(selectedCategoryIds).size > 0 || get(selectedGroupId) !== null) && get(selectedMonth) !== null;
		untrack(() => {
			if (isVisible) {
				set(inspectorMonth, get(selectedMonth), true);
				set(inspectorCategoryIds, new Set(get(selectedCategoryIds)), true);
				set(inspectorGroupId, get(selectedGroupId), true);
				const duration = get(isMobileMode) ? 0 : 1e3;
				if (get(isMobileMode)) {
					animatedInspectorWidth.set(get(maxInspectorWidth), { duration: 0 });
					set(isInspectorLoading, false);
				} else setTimeout(() => {
					if ((get(selectedCategoryIds).size > 0 || get(selectedGroupId) !== null) && get(selectedMonth)) animatedInspectorWidth.set(get(maxInspectorWidth), { duration }).then(() => {
						set(isInspectorLoading, false);
					});
				}, 50);
				set(isSlidingClosed, false);
			} else {
				set(isInspectorLoading, false);
				const duration = get(isMobileMode) ? 0 : 1e3;
				set(isTransitioningView, true);
				set(isSlidingClosed, false);
				if (get(anchorMonthStr) && get(tableScrollContainer) && !get(isMobileMode)) scrollToMonth(get(anchorMonthStr), "smooth");
				if (get(isMobileMode)) animatedInspectorWidth.set(0, { duration: 0 }).then(() => {
					set(inspectorMonth, null);
					set(inspectorCategoryIds, /* @__PURE__ */ new Set(), true);
					set(inspectorGroupId, null);
					set(isSlidingClosed, false);
					set(isTransitioningView, false);
				});
				else animatedInspectorWidth.set(0, { duration }).then(() => {
					if ($animatedInspectorWidth() === 0) {
						set(inspectorMonth, null);
						set(inspectorCategoryIds, /* @__PURE__ */ new Set(), true);
						set(inspectorGroupId, null);
						set(isSlidingClosed, false);
					}
					set(isTransitioningView, false);
				});
			}
		});
	});
	let liveCalculationResult = /* @__PURE__ */ user_derived(() => {
		if (!get(currentExpression)) return null;
		return evaluateMathExpression(get(currentExpression));
	});
	let liveCalculationError = /* @__PURE__ */ user_derived(() => {
		if (!get(currentExpression)) return false;
		if (/[\+\-\*\/]/.test(get(currentExpression))) {
			const res = evaluateMathExpression(get(currentExpression));
			return res === null || isNaN(res);
		}
		return false;
	});
	let isMathModeActive = /* @__PURE__ */ user_derived(() => {
		if (!get(activeEditingCell) || !get(currentExpression)) return false;
		if (/^-?\d*\.?\d*$/.test(get(currentExpression).trim())) return false;
		return /[\+\-\*\/]/.test(get(currentExpression));
	});
	let loadedMonths = /* @__PURE__ */ state(proxy([]));
	user_effect(() => {
		if (get(allMonths).length === 0) {
			set(loadedMonths, [], true);
			return;
		}
		const activeMonth = get(debouncedAnchorMonthStr);
		const anchorIdx = get(allMonths).indexOf(activeMonth);
		const targetSize = get(viewMonthsCount) === 1 ? 25 : Math.min(21, 5 * get(viewMonthsCount));
		const maxAvailableSize = Math.min(get(allMonths).length, targetSize);
		if (anchorIdx === -1) {
			untrack(() => {
				if (get(loadedMonths).length !== maxAvailableSize) set(loadedMonths, get(allMonths).slice(0, maxAvailableSize), true);
			});
			return;
		}
		untrack(() => {
			const currentStartIdx = get(loadedMonths).length > 0 ? get(allMonths).indexOf(get(loadedMonths)[0]) : -1;
			const currentEndIdx = get(loadedMonths).length > 0 ? get(allMonths).indexOf(get(loadedMonths)[get(loadedMonths).length - 1]) : -1;
			const edgeBuffer = Math.max(3, get(viewMonthsCount));
			if (get(loadedMonths).length !== maxAvailableSize || currentStartIdx === -1 || currentEndIdx === -1 || anchorIdx - currentStartIdx < edgeBuffer && currentStartIdx > 0 || currentEndIdx - anchorIdx < edgeBuffer && currentEndIdx < get(allMonths).length - 1) {
				const beforeCount = Math.floor((targetSize - 1) / 2);
				let start = Math.max(0, anchorIdx - beforeCount);
				let end = Math.min(get(allMonths).length, start + targetSize);
				if (end - start < targetSize) start = Math.max(0, end - targetSize);
				set(loadedMonths, get(allMonths).slice(start, end), true);
			}
		});
	});
	let visibleMonths = /* @__PURE__ */ user_derived(() => get(viewMonthsCount) === 1 || get(isMobileMode) ? get(anchorMonthStr) ? [get(anchorMonthStr)] : [] : get(loadedMonths));
	let requiredLoadingMonths = /* @__PURE__ */ user_derived(() => {
		const defaultAnchor = get(anchorMonthStr) || currentMonthStr;
		const base = get(visibleMonths).length > 0 ? get(visibleMonths) : defaultAnchor ? [defaultAnchor] : [];
		if (base.length === 0) return [];
		const sorted = [...base].sort();
		const earliest = sorted[0];
		const latest = sorted[sorted.length - 1];
		const set = new Set(base);
		if (earliest && earliest.includes("-")) {
			let [earliestY, earliestM] = earliest.split("-").map(Number);
			for (let i = 1; i <= 2; i++) {
				let m = earliestM - i;
				let y = earliestY;
				while (m < 1) {
					m += 12;
					y--;
				}
				set.add(`${y}-${String(m).padStart(2, "0")}-01`);
			}
		}
		if (latest && latest.includes("-")) {
			let [latestY, latestM] = latest.split("-").map(Number);
			for (let i = 1; i <= 2; i++) {
				let m = latestM + i;
				let y = latestY;
				while (m > 12) {
					m -= 12;
					y++;
				}
				set.add(`${y}-${String(m).padStart(2, "0")}-01`);
			}
		}
		return Array.from(set).sort();
	});
	let leftSpacerWidth = /* @__PURE__ */ user_derived(() => {
		if (get(viewMonthsCount) === 1 || get(isMobileMode)) return 0;
		if (get(allMonths).length === 0 || get(loadedMonths).length === 0) return 0;
		const startIdx = get(allMonths).indexOf(get(loadedMonths)[0]);
		return startIdx > 0 ? startIdx * $animatedMonthWidth() : 0;
	});
	let rightSpacerWidth = /* @__PURE__ */ user_derived(() => {
		if (get(viewMonthsCount) === 1 || get(isMobileMode)) return 0;
		if (get(allMonths).length === 0 || get(loadedMonths).length === 0) return 0;
		const startIdx = get(allMonths).indexOf(get(loadedMonths)[0]);
		const remaining = get(allMonths).length - startIdx - get(loadedMonths).length;
		return remaining > 0 ? remaining * $animatedMonthWidth() : 0;
	});
	user_effect(() => {
		if (budgetRepository.isEmberSyncMode) return;
		budgetRepository.getCategoryCount().then((count) => {
			if (budgetRepository.isEmberSyncMode) return;
			if (count === 0) handleResetMockData();
		});
	});
	user_effect(() => {
		const handleKeyDownCapture = (e) => {
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && !e.altKey) if (document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement) {
				e.preventDefault();
				e.stopImmediatePropagation();
				document.activeElement.select();
			} else {
				e.preventDefault();
				e.stopImmediatePropagation();
				handleSelectAllMonth(get(selectedMonth) || get(anchorMonthStr) || currentMonthStr, true);
			}
		};
		window.addEventListener("keydown", handleKeyDownCapture, true);
		return () => {
			window.removeEventListener("keydown", handleKeyDownCapture, true);
		};
	});
	let hoveredMonthVal = /* @__PURE__ */ state(null);
	let hoverTooltipX = /* @__PURE__ */ state(0);
	let isHoveringSlider = /* @__PURE__ */ state(false);
	function handleSliderMouseMove(event) {
		const container = event.currentTarget;
		const rect = container.getBoundingClientRect();
		const clientX = event.clientX;
		set(hoverTooltipX, clientX - rect.left);
		const slider = container.querySelector("input[type=\"range\"]");
		if (!slider) return;
		const sliderRect = slider.getBoundingClientRect();
		const thumbWidth = 16;
		const activeWidth = sliderRect.width - thumbWidth;
		const relativeX = clientX - sliderRect.left - thumbWidth / 2;
		let pct = activeWidth > 0 ? relativeX / activeWidth : 0;
		if (pct < 0) pct = 0;
		if (pct > 1) pct = 1;
		const hoveredIndex = Math.round(pct * (get(allMonths).length - 1));
		const targetMonth = get(allMonths)[hoveredIndex];
		if (targetMonth) set(hoveredMonthVal, formatMonthHeader(targetMonth), true);
	}
	function getMonthString(date) {
		return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
	}
	function jumpToCurrentMonth() {
		if (get(isTransitioningView)) return;
		const todayIdx = getTodayIndex();
		const todayMonth = get(allMonths)[todayIdx];
		if (todayMonth) {
			set(anchorMonthStr, todayMonth, true);
			if (get(selectedMonth)) set(selectedMonth, todayMonth, true);
			budgetRepository.ensureMonthLoaded(todayMonth);
			scrollToMonth(todayMonth, "smooth");
		}
	}
	function stepMonth(dir) {
		if (get(isTransitioningView)) return;
		const idx = get(allMonths).indexOf(get(anchorMonthStr));
		if (idx !== -1 && idx + dir >= 0 && idx + dir < get(allMonths).length) {
			const targetMonth = get(allMonths)[idx + dir];
			set(anchorMonthStr, targetMonth, true);
			if (get(selectedMonth)) set(selectedMonth, targetMonth, true);
			budgetRepository.ensureMonthLoaded(targetMonth);
			scrollToMonth(targetMonth, "smooth");
		}
	}
	function selectMonth(mStr) {
		if (get(allMonths).includes(mStr)) {
			set(anchorMonthStr, mStr, true);
			if (get(selectedMonth)) set(selectedMonth, mStr, true);
			budgetRepository.ensureMonthLoaded(mStr);
			scrollToMonth(mStr, "auto");
			set(showMonthPicker, false);
		}
	}
	function handleScrubberStart() {}
	let scrubberMax = /* @__PURE__ */ user_derived(() => get(allMonths).length > 0 ? get(allMonths).length - 1 : 0);
	const sessionStartTime = Date.now();
	const canUndo = /* @__PURE__ */ user_derived(() => historyManager.canUndo);
	const canRedo = /* @__PURE__ */ user_derived(() => historyManager.canRedo);
	function undo() {
		historyManager.undo();
	}
	function redo() {
		historyManager.redo();
	}
	function triggerRecentMoves() {
		set(showRecentMovesModal, true);
	}
	function getTodayIndex() {
		const today = /* @__PURE__ */ new Date();
		const todayMonthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-01`;
		const idx = get(allMonths).indexOf(todayMonthStr);
		if (idx !== -1) return idx;
		const fallbackStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
		const fIdx = get(allMonths).findIndex((m) => m.startsWith(fallbackStr));
		if (fIdx !== -1) return fIdx;
		return get(allMonths).length - 1;
	}
	function formatDateDisplay(dateStr) {
		if (!dateStr || typeof dateStr !== "string") return "";
		const parts = dateStr.split("-");
		if (parts.length === 3) return `${parts[1]}/${parts[2]}/${parts[0]}`;
		return dateStr;
	}
	function handleManualScrollStart() {
		cancelScrollAnimation();
		lastProgrammaticScrollLeft = -1;
		set(isUserScrolling, true);
		if (snapTimeout) clearTimeout(snapTimeout);
	}
	function handleModalTableWheel(e) {
		e.stopPropagation();
		if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
			e.preventDefault();
			return;
		}
		const scrollContainer = e.target?.closest(".ynab-table-wrapper");
		if (!scrollContainer) {
			e.preventDefault();
			return;
		}
		const { scrollTop, scrollHeight, clientHeight } = scrollContainer;
		if (!(scrollHeight > clientHeight)) {
			e.preventDefault();
			return;
		}
		const isScrollingDown = e.deltaY > 0;
		const isScrollingUp = e.deltaY < 0;
		const isAtTop = scrollTop <= .5;
		const isAtBottom = Math.ceil(scrollTop + clientHeight) >= scrollHeight - 1;
		if (isScrollingDown && isAtBottom || isScrollingUp && isAtTop) e.preventDefault();
	}
	function handleNotePopupWheel(e) {
		e.stopPropagation();
		if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
			e.preventDefault();
			return;
		}
		const textarea = e.target?.closest("textarea");
		if (!textarea) {
			e.preventDefault();
			return;
		}
		const { scrollTop, scrollHeight, clientHeight } = textarea;
		if (!(scrollHeight > clientHeight)) {
			e.preventDefault();
			return;
		}
		const isScrollingDown = e.deltaY > 0;
		const isScrollingUp = e.deltaY < 0;
		const isAtTop = scrollTop <= .5;
		const isAtBottom = Math.ceil(scrollTop + clientHeight) >= scrollHeight - 1;
		if (isScrollingDown && isAtBottom || isScrollingUp && isAtTop) e.preventDefault();
	}
	function handleTableScroll(e) {
		const container = e.currentTarget;
		if (!container) return;
		if (get(isLayoutReflowing) || get(isTransitioningView)) return;
		if (get(isEditingNote) && container.scrollLeft !== get(lastKnownScrollLeft)) {
			container.scrollLeft = get(lastKnownScrollLeft);
			return;
		}
		const currentScroll = container.scrollLeft;
		const currentScrollTop = container.scrollTop;
		const deltaX = Math.abs(currentScroll - get(lastKnownScrollLeft));
		if (get(showTxModal)) {
			if (deltaX > 1) set(showTxModal, false);
			else if (get(activeTargetElement)) {
				const containerRect = container.getBoundingClientRect();
				const cellRect = get(activeTargetElement).getBoundingClientRect();
				if (cellRect.bottom < containerRect.top + get(tableHeaderHeight) || cellRect.top > containerRect.bottom) set(showTxModal, false);
				else set(targetRect, cellRect, true);
			}
		}
		if (get(showMoveMoneyModal)) {
			if (deltaX > 1) set(showMoveMoneyModal, false);
			else if (get(activeMoveMoneyElement)) {
				const containerRect = container.getBoundingClientRect();
				const cellRect = get(activeMoveMoneyElement).getBoundingClientRect();
				if (cellRect.bottom < containerRect.top + get(tableHeaderHeight) || cellRect.top > containerRect.bottom) set(showMoveMoneyModal, false);
				else set(moveMoneyTargetRect, cellRect, true);
			}
		}
		if (get(viewMonthsCount) === 1) return;
		if (snapTimeout) clearTimeout(snapTimeout);
		const currentClientWidth = container.clientWidth;
		const currentClientHeight = container.clientHeight;
		const sizeChanged = lastKnownClientWidth === 0 || currentClientWidth !== lastKnownClientWidth || currentClientHeight !== lastKnownClientHeight;
		lastKnownClientWidth = currentClientWidth;
		lastKnownClientHeight = currentClientHeight;
		if (sizeChanged) {
			set(lastKnownScrollLeft, currentScroll, true);
			return;
		}
		if (get(activeRtaPopupMonth) !== null) set(activeRtaPopupMonth, null);
		const deltaY = Math.abs(currentScrollTop - lastKnownScrollTop);
		set(lastKnownScrollLeft, currentScroll, true);
		lastKnownScrollTop = currentScrollTop;
		if (deltaY > deltaX) return;
		if (lastProgrammaticScrollLeft !== -1 && Math.abs(currentScroll - lastProgrammaticScrollLeft) < 3) return;
		if (get(isTransitioningView)) cancelScrollAnimation();
		set(isUserScrolling, true);
		if (get(isMobileMode) && get(selectedCategoryIds).size > 0 && get(selectedMonth) && lastProgrammaticScrollLeft === -1) {
			if (!get(isSlidingClosed)) {
				const scrollDiff = currentScroll - get(lastKnownScrollLeft);
				if (Math.abs(scrollDiff) > 2) {
					set(isSlidingClosed, true);
					set(startScrollLeft, get(lastKnownScrollLeft), true);
					set(scrollDirection, scrollDiff > 0 ? "right" : "left", true);
					set(accumulatedDeltaX, 0);
				}
			}
			if (get(isSlidingClosed)) {
				let targetWidth = get(maxInspectorWidth);
				if (get(scrollDirection) === "right") {
					const incrementalDelta = currentScroll - get(startScrollLeft);
					set(accumulatedDeltaX, Math.max(0, Math.min(get(maxInspectorWidth), get(accumulatedDeltaX) + incrementalDelta)), true);
					targetWidth = get(maxInspectorWidth) - get(accumulatedDeltaX);
				} else {
					set(accumulatedDeltaX, Math.max(0, Math.min(get(maxInspectorWidth), get(startScrollLeft) - currentScroll)), true);
					targetWidth = get(maxInspectorWidth) - get(accumulatedDeltaX);
				}
				if (targetWidth <= 0) {
					if (scrollTimeout) clearTimeout(scrollTimeout);
					handleCancelSelection();
					set(isSlidingClosed, false);
					set(accumulatedDeltaX, 0);
					set(lastKnownScrollLeft, currentScroll, true);
					return;
				}
				if (targetWidth >= get(maxInspectorWidth)) {
					set(isSlidingClosed, false);
					set(accumulatedDeltaX, 0);
					animatedInspectorWidth.set(get(maxInspectorWidth), { duration: 0 });
				} else animatedInspectorWidth.set(targetWidth, { duration: 0 });
				if (scrollTimeout) clearTimeout(scrollTimeout);
				scrollTimeout = setTimeout(() => {
					if (get(isSlidingClosed) && (get(selectedCategoryIds).size > 0 || get(selectedGroupId) !== null) && get(selectedMonth)) if ($animatedInspectorWidth() < get(maxInspectorWidth) / 2) animatedInspectorWidth.set(0, { duration: 200 }).then(() => {
						if ($animatedInspectorWidth() === 0) {
							handleCancelSelection();
							set(isSlidingClosed, false);
							set(accumulatedDeltaX, 0);
						}
					});
					else animatedInspectorWidth.set(get(maxInspectorWidth), { duration: 200 }).then(() => {
						set(isSlidingClosed, false);
						set(accumulatedDeltaX, 0);
					});
				}, 150);
				set(lastKnownScrollLeft, currentScroll, true);
				return;
			}
		}
		const scrollCenter = currentScroll + container.clientWidth / 2;
		let currentX = get(categoryColumnWidth);
		let foundMonth = "";
		for (const mDate of get(allMonths)) {
			const colWidth = $animatedMonthWidth() + (get(inspectorMonth) === mDate ? get(activeInspectorWidth) : 0);
			if (scrollCenter >= currentX && scrollCenter < currentX + colWidth) {
				foundMonth = mDate;
				break;
			}
			currentX += colWidth;
		}
		if (foundMonth && foundMonth !== get(anchorMonthStr)) {
			if (lastProgrammaticScrollLeft === -1) set(anchorMonthStr, foundMonth, true);
		}
		set(lastKnownScrollLeft, currentScroll, true);
	}
	user_effect(() => {
		if (get(allMonths).length > 0 && !get(hasAutoAligned)) {
			set(hasAutoAligned, true);
			const urlMonth = getInitialMonthFromUrl();
			const targetMonth = (urlMonth && get(allMonths).includes(urlMonth) ? urlMonth : null) || (get(anchorMonthStr) && get(allMonths).includes(get(anchorMonthStr)) ? get(anchorMonthStr) : null) || get(allMonths)[getTodayIndex()];
			set(anchorMonthStr, targetMonth, true);
			setTimeout(() => {
				scrollToMonth(targetMonth, "auto");
			}, 100);
		}
	});
	let previousFirstMonth = /* @__PURE__ */ state(null);
	let previousMonthsLength = /* @__PURE__ */ state(0);
	user_effect(() => {
		if (get(allMonths).length > 0 && get(previousFirstMonth) && get(allMonths)[0] !== get(previousFirstMonth)) {
			const prependedCount = get(allMonths).indexOf(get(previousFirstMonth));
			if (prependedCount > 0 && get(tableScrollContainer)) {
				const shiftPx = prependedCount * $animatedMonthWidth();
				get(tableScrollContainer).scrollLeft += shiftPx;
				lastProgrammaticScrollLeft += shiftPx;
			}
			if (get(anchorMonthStr) && !get(isInitialLoading)) untrack(() => {
				tick().then(() => {
					scrollToMonth(get(anchorMonthStr), "auto");
				});
			});
		}
		if (get(allMonths).length > 0) set(previousFirstMonth, get(allMonths)[0], true);
		set(previousMonthsLength, get(allMonths).length, true);
	});
	let gridData = /* @__PURE__ */ user_derived(() => {
		if (get(groups).length === 0) return [];
		const filteredCats = get(categories).filter((c) => c.name.toLowerCase().includes(get(searchQuery).toLowerCase()));
		const visibleGroupsList = get(groups).filter((g) => !g.hidden && !g.deleted && g.name.trim().toLowerCase() !== "hidden categories");
		const hiddenGroupIds = new Set(get(groups).filter((g) => g.hidden && !g.deleted).map((g) => g.group_id));
		const mappedVisible = visibleGroupsList.map((g) => {
			const rows = filteredCats.filter((c) => c.group_id === g.group_id && !c.hidden && !c.deleted).map((c) => {
				const rowBudgets = {};
				for (const m of get(allMonths)) rowBudgets[m] = get(budgetLookupMap).get(`${c.category_id}_${m}`) || {
					category_id: c.category_id,
					month: m,
					budgeted: 0,
					activity: 0,
					balance: 0
				};
				return {
					category: c,
					budgets: rowBudgets
				};
			});
			return {
				group: g,
				rows,
				summaryRows: rows
			};
		}).filter((group) => group.rows.length > 0 || get(searchQuery) === "");
		const hiddenCats = filteredCats.filter((c) => !c.deleted && (c.hidden || hiddenGroupIds.has(c.group_id)));
		if (hiddenCats.length > 0) {
			const hiddenRows = hiddenCats.map((c) => {
				const rowBudgets = {};
				for (const m of get(allMonths)) rowBudgets[m] = get(budgetLookupMap).get(`${c.category_id}_${m}`) || {
					category_id: c.category_id,
					month: m,
					budgeted: 0,
					activity: 0,
					balance: 0
				};
				return {
					category: c,
					budgets: rowBudgets
				};
			});
			mappedVisible.push({
				group: {
					group_id: "hidden_group_virtual",
					name: "Hidden Categories",
					hidden: false,
					deleted: false
				},
				rows: get(isHiddenGroupLoaded) || get(searchQuery) !== "" ? hiddenRows : [],
				summaryRows: hiddenRows
			});
		}
		return mappedVisible;
	});
	let visibleCategoryIds = /* @__PURE__ */ user_derived(() => {
		const list = [];
		for (const g of get(gridData)) if (!isGroupCollapsed(g.group.group_id)) for (const r of g.rows) list.push(r.category.category_id);
		return list;
	});
	let monthStats = /* @__PURE__ */ user_derived(() => {
		const stats = {};
		for (const m of get(visibleMonths)) {
			let budgeted = 0;
			let activity = 0;
			let available = 0;
			let rawAvailableTotal = 0;
			for (const c of get(categories)) {
				const adjustedB = get(budgetLookupMap).get(`${c.category_id}_${m}`);
				if (adjustedB) {
					budgeted += adjustedB.budgeted;
					activity += adjustedB.activity;
					available += adjustedB.balance;
				}
				const rawB = get(rawMonthlyBudgetsMap).get(`${c.category_id}_${m}`);
				if (rawB) rawAvailableTotal += rawB.balance;
			}
			const uncat = get(uncategorizedMonthStats)[m];
			if (uncat) {
				activity += uncat.activity;
				available += uncat.balance;
				rawAvailableTotal += uncat.balance;
			}
			let schedMonthSum = 0;
			if (settingsService.enableScheduledInActivity) for (const tx of budgetRepository.scheduledTransactions) {
				if (!tx.category_id || !tx.date || tx.deleted || tx.is_deleted) continue;
				if (tx.date.slice(0, 7) + "-01" === m) schedMonthSum += tx.amount;
			}
			stats[m] = {
				budgeted,
				activity,
				available,
				hasScheduledActivity: settingsService.enableScheduledInActivity && schedMonthSum !== 0,
				hasScheduledAvailable: settingsService.enableScheduledInActivity && Math.abs(available - rawAvailableTotal) > .001
			};
		}
		return stats;
	});
	let rtaBreakdowns = /* @__PURE__ */ user_derived(() => {
		const breakdowns = {};
		get(allMonths).indexOf(currentMonthStr);
		const scheduledInflowByMonth = /* @__PURE__ */ new Map();
		if (settingsService.enableScheduledInActivity && get(incomeCategoryIds).length > 0) for (const tx of budgetRepository.scheduledTransactions) {
			if (!tx.category_id || !tx.date || tx.deleted || tx.is_deleted) continue;
			if (!get(incomeCategoryIds).includes(tx.category_id)) continue;
			const yearMonth = tx.date.slice(0, 7);
			if (tx.upcoming_instances && tx.upcoming_instances.length > 0) {
				if (!tx.upcoming_instances.some((d) => d.startsWith(yearMonth))) continue;
			}
			const month = yearMonth + "-01";
			scheduledInflowByMonth.set(month, (scheduledInflowByMonth.get(month) || 0) + (tx.amount || 0));
		}
		const availableToBudgetMap = {};
		const sortedAllMonths = [...get(allMonths)].sort((a, b) => a.localeCompare(b));
		for (let i = 0; i < sortedAllMonths.length; i++) {
			const m = sortedAllMonths[i];
			const meta = get(monthlyMetadataMap).get(m);
			const scheduledInflow = scheduledInflowByMonth.get(m) ?? 0;
			if (settingsService.enableScheduledInActivity) if (m <= currentMonthStr) availableToBudgetMap[m] = (meta && meta.available_to_budget !== void 0 ? meta.available_to_budget : meta ? meta.available_to_budget ?? meta.to_be_budgeted : 0) + scheduledInflow;
			else if (i > 0) {
				const prevM = sortedAllMonths[i - 1];
				const prevVal = availableToBudgetMap[prevM] || 0;
				const meta_prev = get(monthlyMetadataMap).get(prevM);
				const overspentPrev = meta_prev && meta_prev.over_spent !== void 0 ? Math.abs(meta_prev.over_spent) : get(monthlyOverspendingTotals)[prevM] || 0;
				const inflow = (meta ? meta.immediate_income ?? meta.income : 0) + scheduledInflow;
				const budgeted = meta ? meta.budgeted ?? (get(monthlyBudgetedTotals)[m] || 0) : get(monthlyBudgetedTotals)[m] || 0;
				availableToBudgetMap[m] = prevVal + inflow - overspentPrev - budgeted;
			} else availableToBudgetMap[m] = (meta ? meta.available_to_budget ?? meta.to_be_budgeted : 0) + scheduledInflow;
			else if (meta && meta.available_to_budget !== void 0) availableToBudgetMap[m] = meta.available_to_budget;
			else if (i > 0) {
				const prevM = sortedAllMonths[i - 1];
				const prevVal = availableToBudgetMap[prevM] || 0;
				const meta_prev = get(monthlyMetadataMap).get(prevM);
				const overspentPrev = meta_prev && meta_prev.over_spent !== void 0 ? Math.abs(meta_prev.over_spent) : get(monthlyOverspendingTotals)[prevM] || 0;
				const inflow = meta ? meta.immediate_income ?? meta.income : 0;
				const budgeted = meta ? meta.budgeted ?? (get(monthlyBudgetedTotals)[m] || 0) : get(monthlyBudgetedTotals)[m] || 0;
				availableToBudgetMap[m] = prevVal + inflow - overspentPrev - budgeted;
			} else availableToBudgetMap[m] = meta ? meta.available_to_budget ?? meta.to_be_budgeted : 0;
		}
		const suffixBudgeted = /* @__PURE__ */ new Map();
		{
			let running = 0;
			for (let j = get(allMonths).length - 1; j >= 0; j--) {
				const mj = get(allMonths)[j];
				suffixBudgeted.set(mj, running);
				const metaj = get(monthlyMetadataMap).get(mj);
				running += metaj?.budgeted !== void 0 ? metaj.budgeted : get(monthlyBudgetedTotals)[mj] || 0;
			}
		}
		for (let i = 0; i < get(allMonths).length; i++) {
			const m = get(allMonths)[i];
			const meta = get(monthlyMetadataMap).get(m);
			const parts = m.split("-");
			let prevY = parseInt(parts[0]);
			let prevM = parseInt(parts[1]) - 1;
			if (prevM === 0) {
				prevM = 12;
				prevY--;
			}
			const prevMonthStr = `${prevY}-${String(prevM).padStart(2, "0")}-01`;
			const meta_prev = get(monthlyMetadataMap).get(prevMonthStr);
			let leftover = availableToBudgetMap[prevMonthStr] || 0;
			if (Math.abs(leftover) < .005) leftover = 0;
			const nativeInflow = meta && meta.immediate_income !== void 0 ? meta.immediate_income : meta ? meta.income : 0;
			const scheduledInflow = scheduledInflowByMonth.get(m) ?? 0;
			const inflow = nativeInflow + scheduledInflow;
			const overspendingPrev = meta_prev && meta_prev.over_spent !== void 0 ? Math.abs(meta_prev.over_spent) : get(monthlyOverspendingTotals)[prevMonthStr] || 0;
			const assignedThis = meta && meta.budgeted !== void 0 ? meta.budgeted : get(monthlyBudgetedTotals)[m] || 0;
			const baseRTA = availableToBudgetMap[m] || 0;
			let assignedFuture = suffixBudgeted.get(m) ?? 0;
			if (Math.abs(assignedFuture) < .005) assignedFuture = 0;
			let total = baseRTA < 0 ? baseRTA : Math.max(0, baseRTA - assignedFuture);
			if (Math.abs(total) < .005) total = 0;
			let rolloverRta = leftover - overspendingPrev - assignedThis;
			if (Math.abs(rolloverRta) < .005) rolloverRta = 0;
			const nativeLeftover = meta_prev ? meta_prev.available_to_budget ?? meta_prev.to_be_budgeted ?? 0 : 0;
			const hasScheduledDot = settingsService.enableScheduledInActivity && (scheduledInflow > 0 || Math.abs(leftover - nativeLeftover) > .001);
			breakdowns[m] = {
				leftover,
				overspendingPrev,
				inflow,
				assignedThis,
				assignedFuture,
				total,
				prevMonthStr: formatMonthHeader(prevMonthStr) || "prev. month",
				rolloverRta,
				hasScheduledDot,
				nativeLeftover,
				scheduledInflow
			};
		}
		return breakdowns;
	});
	user_effect(() => {
		if (typeof window !== "undefined") {
			window.rtaBreakdowns = get(rtaBreakdowns);
			window.currentMonthStr = currentMonthStr;
			window.db = db;
		}
	});
	function getTimestamp() {
		const d = /* @__PURE__ */ new Date();
		return d.toTimeString().split(" ")[0] + "." + String(d.getMilliseconds()).padStart(3, "0");
	}
	user_effect(() => {
		console.log(`[${getTimestamp()}] [Advanced Plan Svelte] uncategorizedTransactions updated:`, get(uncategorizedTransactions).length, get(uncategorizedTransactions));
		console.log(`[${getTimestamp()}] [Advanced Plan Svelte] showUncategorizedRow is:`, get(showUncategorizedRow));
	});
	user_effect(() => {
		const handleExtMessage = async (e) => {
			const { type, payload } = e.detail || {};
			if (type === "ACTIVATED") {
				const targetMonthStr = getInitialMonthFromUrl();
				if (targetMonthStr && get(allMonths).includes(targetMonthStr)) {
					set(anchorMonthStr, targetMonthStr, true);
					scrollToMonth(targetMonthStr, "auto");
				}
			} else if (type === "INITIAL_USER_DATA") {
				const { budget_version, user_budget } = payload || {};
				if (budget_version && user_budget) {
					if (budget_version.currency_format) localStorage.setItem("ynab_currency_format", typeof budget_version.currency_format === "string" ? budget_version.currency_format : JSON.stringify(budget_version.currency_format));
					if (budget_version.date_format) localStorage.setItem("ynab_date_format", typeof budget_version.date_format === "string" ? budget_version.date_format : JSON.stringify(budget_version.date_format));
					const incomingBudgetId = budget_version.id || budget_version.budget_id;
					if (incomingBudgetId && emberSync.activeBudgetId !== incomingBudgetId) {
						console.warn(`[Advanced Plan] Budget switch detected in getInitialUserData: ${emberSync.activeBudgetId} -> ${incomingBudgetId}. Switching active budget partition...`);
						emberSync.activeBudgetId = incomingBudgetId;
						budgetRepository.clearInMemoryState();
						await budgetRepository.refreshAllFromDB();
					} else if (!emberSync.activeBudgetId && incomingBudgetId) emberSync.activeBudgetId = incomingBudgetId;
				}
			} else if (type === "BUDGET_SWITCH_STARTING") {
				const { budgetId } = payload || {};
				if (budgetId && emberSync.activeBudgetId !== budgetId) {
					console.warn(`[Advanced Plan] BUDGET_SWITCH_STARTING in +page.svelte: switching to ${budgetId}`);
					emberSync.activeBudgetId = budgetId;
					budgetRepository.clearInMemoryState();
					await budgetRepository.refreshAllFromDB();
				}
			}
		};
		if (typeof window !== "undefined") window.addEventListener("YNAB_EXT_MESSAGE", handleExtMessage);
		return () => {
			if (typeof window !== "undefined") window.removeEventListener("YNAB_EXT_MESSAGE", handleExtMessage);
		};
	});
	user_effect(() => {
		if (typeof document !== "undefined" && get(anchorMonthStr)) {
			const planLink = document.querySelector(".navlink-budget a");
			if (planLink) {
				const href = planLink.getAttribute("href");
				if (href) {
					const match = href.match(/^\/([^/]+)\/budget/);
					if (match) {
						const targetHref = `/${match[1]}/budget/${get(anchorMonthStr).replace(/-/g, "").slice(0, 6)}`;
						if (planLink.getAttribute("href") !== targetHref) planLink.setAttribute("href", targetHref);
						const targetHrefWithHash = `${targetHref}#advanced`;
						if (window.location.hash.includes("advanced") && window.location.pathname + window.location.hash !== targetHrefWithHash) window.history.replaceState(null, "", targetHrefWithHash);
					}
				}
			}
		}
	});
	function toggleRtaPopup(monthStr, event) {
		event.stopPropagation();
		if (get(activeRtaPopupMonth) === monthStr) set(activeRtaPopupMonth, null);
		else {
			set(activeRtaPopupMonth, monthStr, true);
			set(rtaPopupShowTransactions, false);
			set(rtaPopupTransactions, [], true);
		}
	}
	async function loadRtaInflowTransactions(monthStr) {
		set(rtaPopupLoading, true);
		set(rtaPopupShowTransactions, true);
		set(rtaPopupTransactions, [], true);
		const yearMonth = monthStr.slice(0, 7);
		if (get(incomeCategoryIds).length === 0) {
			set(rtaPopupTransactions, [], true);
			set(rtaPopupLoading, false);
			return;
		}
		try {
			const regularTxs = await db.transactions.where("category_id").anyOf(get(incomeCategoryIds)).filter((t) => !t.deleted && !t.is_pending && t.source !== "matched_pending" && t.source !== "matched_import" && t.date.startsWith(yearMonth)).toArray();
			const matchedImportIds = new Set(regularTxs.filter((t) => t.matched_transaction_id).map((t) => t.matched_transaction_id));
			const dedupedRegularTxs = regularTxs.filter((t) => !matchedImportIds.has(t.id));
			const subTxs = await db.subtransactions.where("category_id").anyOf(get(incomeCategoryIds)).filter((st) => !st.deleted).toArray();
			let matchedSubTxs = [];
			if (subTxs.length > 0) {
				const parentIds = [...new Set(subTxs.map((st) => st.transaction_id))];
				const parents = await db.transactions.bulkGet(parentIds);
				const parentMap = new Map(parents.filter((p) => p !== void 0).map((p) => [p.id, p]));
				matchedSubTxs = subTxs.map((st) => {
					const parent = parentMap.get(st.transaction_id);
					if (!parent || !parent.date.startsWith(yearMonth) || parent.is_pending || parent.source === "matched_pending" || parent.deleted) return null;
					const accountName = parent.accountName || parent.account_name || (parent.account_id ? emberSync.accounts[parent.account_id] || "Unknown Account" : "Unknown Account");
					return {
						id: parent.id,
						accountId: parent.account_id,
						accountName,
						date: parent.date,
						payee: parent.payee || "Split Transaction",
						memo: st.memo || parent.memo || "",
						amount: st.amount,
						isScheduled: false
					};
				}).filter((item) => item !== null);
			}
			const mappedRegularTxs = dedupedRegularTxs.map((t) => {
				const accountName = t.accountName || t.account_name || (t.account_id ? emberSync.accounts[t.account_id] || "Unknown Account" : "Unknown Account");
				return {
					id: t.id,
					accountId: t.account_id,
					accountName,
					date: t.date,
					payee: t.payee || "Transaction",
					memo: t.memo || "",
					amount: t.amount,
					isScheduled: false
				};
			});
			let mappedSchedTxs = [];
			if (settingsService.enableScheduledInActivity) mappedSchedTxs = budgetRepository.scheduledTransactions.filter((tx) => !tx.deleted && !tx.is_deleted && get(incomeCategoryIds).includes(tx.category_id) && tx.date.startsWith(yearMonth)).map((t) => {
				const accountName = t.account_id ? emberSync.accounts[t.account_id] || "Unknown Account" : "Unknown Account";
				return {
					id: t.id,
					accountId: t.account_id,
					accountName,
					date: t.date,
					payee: t.payee || (t.isSubtransaction ? "Scheduled Split Transaction" : "Scheduled Transaction"),
					memo: t.memo || "",
					amount: t.amount,
					isScheduled: true
				};
			});
			set(rtaPopupTransactions, [
				...mappedRegularTxs,
				...matchedSubTxs,
				...mappedSchedTxs
			].sort((a, b) => b.date.localeCompare(a.date)), true);
		} catch (err) {
			console.warn("[Advanced Plan] Failed to load RTA inflow transactions:", err);
		} finally {
			set(rtaPopupLoading, false);
		}
	}
	function handleRtaTransactionClick(tx) {
		set(activeRtaPopupMonth, null);
		onTransactionClick(tx);
	}
	let selectedTargetStatus = /* @__PURE__ */ user_derived(() => {
		if (get(inspectorCategoryIds).size !== 1 || !get(inspectorMonth)) return null;
		const selId = Array.from(get(inspectorCategoryIds))[0];
		const category = get(categories).find((c) => c.category_id === selId);
		if (!category) return null;
		const { goal_type, goal_target, goal_creation_month, goal_created_on, goal_target_month, goal_needs_whole_amount, goal_cadence, goal_cadence_frequency, goal_day } = category;
		const targetVal = typeof goal_target === "number" && !isNaN(goal_target) ? goal_target : typeof goal_target === "string" ? parseFloat(goal_target) || 0 : null;
		const budgetForMonth = get(budgetLookupMap).get(`${selId}_${get(inspectorMonth)}`);
		const assigned = budgetForMonth ? safeNum(budgetForMonth.budgeted) : 0;
		const activity = budgetForMonth ? safeNum(budgetForMonth.activity) : 0;
		const balance = budgetForMonth ? safeNum(budgetForMonth.balance) : 0;
		const prevMonth = getPreviousMonthStr(get(inspectorMonth));
		const prevBudget = get(budgetLookupMap).get(`${selId}_${prevMonth}`);
		const prevBalance = prevBudget ? safeNum(prevBudget.balance) : 0;
		const hasTarget = !!(goal_type && targetVal !== null && targetVal !== void 0);
		const appliesThisMonth = hasTarget && (!goal_creation_month || typeof goal_creation_month !== "string" || get(inspectorMonth).localeCompare(goal_creation_month) >= 0);
		let activeTargetMonthStr = goal_target_month;
		let isDateBased = false;
		let isFullyFunded = false;
		if (goal_cadence !== null && goal_cadence !== void 0 && goal_cadence > 0 && goal_target_month && typeof goal_target_month === "string") {
			const cadenceMonths = getCadenceMonths(goal_cadence, goal_cadence_frequency);
			const [selY, selM] = get(inspectorMonth).split("-").map(Number);
			const [tgtY, tgtM] = goal_target_month.split("-").map(Number);
			if (!isNaN(selY) && !isNaN(selM) && !isNaN(tgtY) && !isNaN(tgtM)) {
				let recurY = tgtY;
				let recurM = tgtM;
				while ((recurY - selY) * 12 + (recurM - selM) < 0) {
					recurM += cadenceMonths;
					while (recurM > 12) {
						recurM -= 12;
						recurY += 1;
					}
				}
				activeTargetMonthStr = `${recurY}-${String(recurM).padStart(2, "0")}-01`;
			}
		}
		let required = 0;
		if (appliesThisMonth && targetVal !== null && targetVal !== void 0) {
			if (activeTargetMonthStr && typeof activeTargetMonthStr === "string") {
				const [selY, selM] = get(inspectorMonth).split("-").map(Number);
				const [tgtY, tgtM] = activeTargetMonthStr.split("-").map(Number);
				if (!isNaN(selY) && !isNaN(selM) && !isNaN(tgtY) && !isNaN(tgtM)) {
					isDateBased = true;
					let diffMonths = (tgtY - selY) * 12 + (tgtM - selM) + 1;
					if (diffMonths < 1) diffMonths = 1;
					if (goal_type === "NEED") {
						const cadenceMonths = getCadenceMonths(goal_cadence, goal_cadence_frequency);
						const cycleStartMonth = getCycleStartMonth(activeTargetMonthStr, cadenceMonths);
						let cycleStartingRollover = 0;
						if (!goal_needs_whole_amount) if (cycleStartMonth === get(inspectorMonth)) cycleStartingRollover = Math.max(0, balance - assigned - activity);
						else {
							const prevCycleMonth = getPreviousMonthStr(cycleStartMonth);
							const prevCycleBudget = get(budgetLookupMap).get(`${selId}_${prevCycleMonth}`);
							cycleStartingRollover = prevCycleBudget ? safeNum(prevCycleBudget.balance) : 0;
						}
						let assignedPrior = 0;
						let currentLoopMonth = cycleStartMonth;
						while (currentLoopMonth.localeCompare(get(inspectorMonth)) < 0) {
							const loopBudget = get(budgetLookupMap).get(`${selId}_${currentLoopMonth}`);
							assignedPrior += loopBudget ? safeNum(loopBudget.budgeted) : 0;
							currentLoopMonth = getNextMonthStr(currentLoopMonth);
						}
						const fundedSoFar = cycleStartingRollover + assignedPrior;
						const remainingToFund = Math.max(0, targetVal - fundedSoFar);
						required = parseFloat((remainingToFund / diffMonths).toFixed(2));
						isFullyFunded = Math.round((fundedSoFar + assigned) * 100) >= Math.round(targetVal * 100);
					} else {
						const currentRollover = diffMonths === 1 ? Math.max(0, balance - assigned - activity) : prevBalance;
						const neededAmount = Math.max(0, targetVal - (currentRollover + activity));
						required = parseFloat((neededAmount / diffMonths).toFixed(2));
						isFullyFunded = Math.round((currentRollover + activity + assigned) * 100) >= Math.round(targetVal * 100);
					}
				}
			}
			if (!isDateBased) {
				const currentRollover = Math.max(0, balance - assigned - activity);
				switch (goal_type) {
					case "MF":
						required = targetVal;
						break;
					case "NEED":
						if (goal_needs_whole_amount) required = targetVal;
						else required = Math.max(0, targetVal - currentRollover);
						break;
					case "TB":
					case "TBD":
						required = Math.max(0, targetVal - (currentRollover + activity));
						break;
				}
				required = parseFloat(required.toFixed(2));
				isFullyFunded = Math.round(assigned * 100) >= Math.round(required * 100);
			}
		}
		const isBalanceGoal = goal_type === "TB" || goal_type === "TBD" || goal_type === "NEED" && goal_needs_whole_amount === false && goal_needs_whole_amount !== null || goal_type === "NEED" && isDateBased;
		const isMet = appliesThisMonth ? isBalanceGoal ? Math.round(balance * 100) >= Math.round((targetVal ?? 0) * 100) : Math.round(assigned * 100) >= Math.round(required * 100) : false;
		const nativeUnderFunded = budgetForMonth?.goal_under_funded ?? null;
		const isOnTrack = appliesThisMonth ? nativeUnderFunded !== null ? nativeUnderFunded <= .005 || Math.round(assigned * 100) >= Math.round(required * 100) : Math.round(assigned * 100) >= Math.round(required * 100) : false;
		const needsMore = appliesThisMonth ? isBalanceGoal ? Math.max(0, parseFloat(((targetVal ?? 0) - balance).toFixed(2))) : Math.max(0, parseFloat((required - assigned).toFixed(2))) : 0;
		const monthlyNeedsMore = appliesThisMonth ? Math.max(0, parseFloat((required - assigned).toFixed(2))) : 0;
		const isWholeAmountGoal = goal_type === "MF" || goal_type === "NEED" && goal_needs_whole_amount === true && !isDateBased;
		const percentNumerator = isWholeAmountGoal ? assigned : balance;
		const percentDenominator = isWholeAmountGoal ? required : (targetVal ?? 0) > 0 ? targetVal : required;
		const calculatedPercent = appliesThisMonth && percentDenominator > 0 ? Math.min(100, Math.round(percentNumerator / percentDenominator * 100)) : isMet ? 100 : 0;
		const nativePercent = budgetForMonth?.goal_percentage_complete ?? null;
		return {
			category,
			hasTarget,
			appliesThisMonth,
			goal_type,
			goal_target: targetVal,
			goal_creation_month,
			goal_created_on: goal_created_on || goal_creation_month || null,
			goal_target_month: activeTargetMonthStr,
			raw_goal_target_month: goal_target_month,
			goal_needs_whole_amount,
			goal_cadence,
			goal_cadence_frequency,
			goal_day: goal_day ?? null,
			assigned,
			activity,
			balance,
			prevBalance,
			required,
			isMet,
			isOnTrack,
			isBalanceGoal,
			needsMore,
			monthlyNeedsMore,
			percent: nativePercent !== null && nativePercent > 0 ? Math.min(100, Math.round(nativePercent)) : isMet && (nativePercent === null || nativePercent === 0) ? 100 : calculatedPercent,
			isFullyFunded,
			isDateBased,
			isFutureGoal: isDateBased && get(inspectorMonth).localeCompare(activeTargetMonthStr || "") < 0,
			goal_snoozed_at: budgetForMonth?.goal_snoozed_at || null
		};
	});
	function handleResetMockData() {
		set(hasAutoAligned, false);
		const mockResponse = generateMockYnabResponse();
		syncManager.resetToMockData(mockResponse);
	}
	function isGroupBudgeted(groupId, month) {
		const groupCats = get(categories).filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length === 0) return false;
		return groupCats.some((cat) => {
			return getGroupBudgetStatus(parseCategoryNote(cat.note).settings, month).active;
		});
	}
	function getGroupBudgetAmount(groupId, month) {
		const groupCats = get(categories).filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length === 0) return null;
		for (const cat of groupCats) {
			const status = getGroupBudgetStatus(parseCategoryNote(cat.note).settings, month);
			if (status.active) return status.amount;
		}
		return null;
	}
	async function enableGroupBudget(groupId, month, initialAmount, groupName) {
		const groupCats = get(categories).filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length === 0) return;
		const updates = [];
		for (const cat of groupCats) {
			const oldBudget = get(budgetLookupMap).get(`${cat.category_id}_${month}`)?.budgeted || 0;
			updates.push({
				category_id: cat.category_id,
				month: "note",
				oldNote: cat.note,
				categoryName: cat.name
			});
			updates.push({
				category_id: cat.category_id,
				month,
				oldBudgeted: oldBudget,
				categoryName: cat.name
			});
		}
		await applyGroupBudgetAndDistribute(groupId, month, initialAmount, groupName);
		for (const update of updates) if (update.month === "note") update.newNote = (await db.categories.get(update.category_id))?.note;
		else update.newBudgeted = get(budgetLookupMap).get(`${update.category_id}_${month}`)?.budgeted || 0;
		historyManager.pushAction({
			description: `Activate group-level budgeting for "${groupName}" in ${formatMonthHeader(month)}: $${initialAmount.toFixed(2)}`,
			updates
		});
	}
	async function disableGroupBudget(groupId, month, groupName) {
		const groupCats = get(categories).filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length === 0) return;
		const updates = [];
		for (const cat of groupCats) {
			const oldBudget = get(budgetLookupMap).get(`${cat.category_id}_${month}`)?.budgeted || 0;
			updates.push({
				category_id: cat.category_id,
				month: "note",
				oldNote: cat.note,
				categoryName: cat.name
			});
			updates.push({
				category_id: cat.category_id,
				month,
				oldBudgeted: oldBudget,
				categoryName: cat.name
			});
		}
		syncManager.addLog(`Deactivating group-level budgeting for group "${groupName}" in ${formatMonthHeader(month)}...`, "info");
		const searchMonth = month.slice(0, 7);
		for (const cat of groupCats) {
			const parsed = parseCategoryNote(cat.note);
			parsed.settings.events = parsed.settings.events.filter((e) => e.month !== searchMonth);
			parsed.settings.events.push({
				type: "disabled",
				month: searchMonth
			});
			const combinedNote = formatCategoryNote(parsed.userNote, parsed.settings);
			await syncManager.updateNote(cat.category_id, combinedNote || null, cat.name);
		}
		syncManager.addLog(`Group-level budgeting deactivated for "${groupName}" in ${formatMonthHeader(month)}.`, "success");
		await syncManager.redistributeAllActiveGroupBudgets();
		for (const update of updates) if (update.month === "note") update.newNote = (await db.categories.get(update.category_id))?.note;
		else update.newBudgeted = get(budgetLookupMap).get(`${update.category_id}_${month}`)?.budgeted || 0;
		historyManager.pushAction({
			description: `Deactivate group-level budgeting for "${groupName}" in ${formatMonthHeader(month)}`,
			updates
		});
	}
	async function applyGroupBudgetAndDistribute(groupId, month, totalGroupBudget, groupName) {
		const groupCats = get(categories).filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length === 0) return;
		const oldAssignments = [];
		const balances = [];
		const averageSpendings = [];
		for (const cat of groupCats) {
			const budget = get(budgetLookupMap).get(`${cat.category_id}_${month}`);
			oldAssignments.push(budget ? budget.budgeted : 0);
			balances.push(budget ? budget.balance : 0);
			const avg = await syncManager.getAverageSpending(cat.category_id, month);
			averageSpendings.push(avg);
		}
		const reduction = oldAssignments.reduce((sum, a) => sum + a, 0) - totalGroupBudget;
		let assignments;
		if (reduction > .001) assignments = syncManager.calculateDrawdownDistribution(oldAssignments, balances, reduction);
		else assignments = syncManager.calculateRatioDistribution(totalGroupBudget, averageSpendings);
		const searchMonth = month.slice(0, 7);
		for (const cat of groupCats) {
			const parsed = parseCategoryNote(cat.note);
			parsed.settings.events = parsed.settings.events.filter((e) => e.month !== searchMonth);
			parsed.settings.events.push({
				type: "active",
				month: searchMonth,
				amount: totalGroupBudget
			});
			const combinedNote = formatCategoryNote(parsed.userNote, parsed.settings);
			await syncManager.updateNote(cat.category_id, combinedNote || null, cat.name);
		}
		for (let i = 0; i < groupCats.length; i++) {
			const cat = groupCats[i];
			const newBudgeted = assignments[i];
			const oldBudget = get(budgetLookupMap).get(`${cat.category_id}_${month}`);
			const oldBudgeted = oldBudget ? oldBudget.budgeted : 0;
			if (Math.abs(newBudgeted - oldBudgeted) > .001) await syncManager.updateBudget(cat.category_id, month, newBudgeted, cat.name);
		}
		syncManager.addLog(`Distributed group budget of $${totalGroupBudget.toFixed(2)} for "${groupName}" in ${formatMonthHeader(month)}.`, "success");
	}
	async function handleGroupBudgetBlur(event, groupId, month, oldValue, groupName) {
		const input = event.currentTarget;
		const valStr = input.value.trim();
		const calculated = evaluateMathExpression(valStr);
		if (calculated !== null && !isNaN(calculated)) input.value = calculated.toFixed(2);
		else if (/[\+\-\*\/]/.test(valStr) || calculated !== null && isNaN(calculated)) input.value = oldValue.toFixed(2);
		const newValue = parseFloat(input.value.replace(/,/g, ""));
		if (isNaN(newValue)) {
			input.value = oldValue.toFixed(2);
			return;
		}
		if (Math.abs(newValue - oldValue) > .001) {
			const groupCats = get(categories).filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
			const updates = [];
			for (const cat of groupCats) {
				const oldBudget = get(budgetLookupMap).get(`${cat.category_id}_${month}`)?.budgeted || 0;
				updates.push({
					category_id: cat.category_id,
					month: "note",
					oldNote: cat.note,
					categoryName: cat.name
				});
				updates.push({
					category_id: cat.category_id,
					month,
					oldBudgeted: oldBudget,
					categoryName: cat.name
				});
			}
			await applyGroupBudgetAndDistribute(groupId, month, newValue, groupName);
			for (const update of updates) if (update.month === "note") update.newNote = (await db.categories.get(update.category_id))?.note;
			else update.newBudgeted = get(budgetLookupMap).get(`${update.category_id}_${month}`)?.budgeted || 0;
			historyManager.pushAction({
				description: `Update group budget for "${groupName}" in ${formatMonthHeader(month)}: $${oldValue.toFixed(2)} → $${newValue.toFixed(2)}`,
				updates
			});
		}
	}
	function handleGroupBudgetKeyDown(event, groupId, month, oldValue, groupName) {
		const input = event.currentTarget;
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			input.value = oldValue.toFixed(2);
			input.blur();
		} else if (event.key === "Enter") {
			event.preventDefault();
			input.blur();
		}
	}
	function handleCellFocus(e, categoryId, month) {
		set(isInspectorLoading, true);
		set(activeEditingCell, {
			categoryId,
			month
		}, true);
		const targetInput = e.currentTarget;
		const rawVal = targetInput.value.replace(/[^0-9.+\-*/() ]/g, "");
		set(currentExpression, rawVal, true);
		targetInput.value = rawVal;
		if (get(selectedMonth) !== month) set(isTransitioningView, true);
		set(selectedMonth, month, true);
		set(selectedCategoryIds, new Set([categoryId]), true);
		set(selectedGroupId, null);
		set(anchorMonthStr, month, true);
		targetInput.select();
		setTimeout(() => {
			if (get(selectedCategoryIds).size > 0 && get(selectedMonth) === month) scrollToMonth(month, "smooth");
		}, 50);
	}
	function handleCellInput(val) {
		set(currentExpression, val.replace(/[^0-9.+\-*/() ]/g, ""), true);
	}
	async function handleCellBlur(event, categoryId, month, oldValue, categoryName) {
		const input = event.currentTarget;
		set(activeEditingCell, null);
		const valStr = input.value.replace(/[^0-9.+\-*/() ]/g, "").trim();
		const calculated = evaluateMathExpression(valStr);
		if (calculated !== null && !isNaN(calculated)) input.value = calculated.toFixed(2);
		else if (/[\+\-\*\/]/.test(valStr) || calculated !== null && isNaN(calculated)) input.value = oldValue.toFixed(2);
		const newValue = parseFloat(input.value.replace(/,/g, ""));
		if (isNaN(newValue)) {
			input.value = oldValue.toFixed(2);
			set(activeEditingCell, null);
			return;
		}
		set(activeEditingCell, null);
		if (Math.abs(newValue - oldValue) > .001) {
			historyManager.pushAction({
				description: `Update "${categoryName}" budget for ${formatMonthHeader(month)}: $${oldValue.toFixed(2)} → $${newValue.toFixed(2)}`,
				updates: [{
					category_id: categoryId,
					month,
					oldBudgeted: oldValue,
					newBudgeted: newValue,
					categoryName
				}]
			});
			await syncManager.updateBudget(categoryId, month, newValue, categoryName);
		}
	}
	function handleCellKeyDown(event, categoryId, month, oldValue, categoryName) {
		const input = event.currentTarget;
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			input.value = oldValue.toFixed(2);
			set(activeEditingCell, null);
			handleCancelSelection();
			input.blur();
		} else if (event.key === "Enter") {
			event.preventDefault();
			input.blur();
		} else if (event.key === "Tab") {
			event.preventDefault();
			event.stopPropagation();
			const idx = get(visibleCategoryIds).indexOf(categoryId);
			if (idx !== -1) {
				let nextIdx = idx + (event.shiftKey ? -1 : 1);
				if (nextIdx < 0) nextIdx = get(visibleCategoryIds).length - 1;
				else if (nextIdx >= get(visibleCategoryIds).length) nextIdx = 0;
				const selector = `input[data-category-id="${get(visibleCategoryIds)[nextIdx]}"][data-month="${month}"]`;
				const nextInput = document.querySelector(selector);
				if (nextInput) {
					nextInput.focus();
					tick().then(() => {
						nextInput.select();
					});
				}
			}
		} else if ([
			"+",
			"-",
			"*",
			"/"
		].includes(event.key)) {
			const opKey = event.key;
			event.preventDefault();
			const currentVal = input.value;
			if (/[\+\-\*\/]\s*$/.test(currentVal)) input.value = currentVal.replace(/[\+\-\*\/]\s*$/, opKey + " ");
			else if (/[\d\)]\s*[\+\-\*\/]\s*[\d\(]/.test(currentVal)) {
				const calculated = evaluateMathExpression(currentVal);
				if (calculated !== null && !isNaN(calculated)) input.value = calculated.toFixed(2) + " " + opKey + " ";
				else input.value = currentVal.trim() + " " + opKey + " ";
			} else input.value = currentVal.trim() + " " + opKey + " ";
			input.selectionStart = input.selectionEnd = input.value.length;
			set(currentExpression, input.value, true);
		}
	}
	function getCellQueueStatus(categoryId, month) {
		return get(syncQueueLookupMap).get(`${categoryId}_${month}`) || null;
	}
	function toggleGroupCollapse(groupId) {
		const wasCollapsed = isGroupCollapsed(groupId);
		if (groupId === "hidden_group_virtual") if (wasCollapsed) {
			if (hiddenGroupTimeout) clearTimeout(hiddenGroupTimeout);
			set(isHiddenGroupLoading, true);
			collapsedGroups[groupId] = false;
			hiddenGroupTimeout = setTimeout(() => {
				set(isHiddenGroupLoading, false);
				set(isHiddenGroupLoaded, true);
				hiddenGroupTimeout = null;
			}, 1e3);
		} else {
			if (hiddenGroupTimeout) {
				clearTimeout(hiddenGroupTimeout);
				hiddenGroupTimeout = null;
			}
			collapsedGroups[groupId] = true;
			set(isHiddenGroupLoading, false);
			set(isHiddenGroupLoaded, false);
		}
		else collapsedGroups[groupId] = !wasCollapsed;
	}
	let showMoveMoneyModal = /* @__PURE__ */ state(false);
	let moveMoneySourceCatId = /* @__PURE__ */ state("");
	let moveMoneySourceCatName = /* @__PURE__ */ state("");
	let moveMoneyMonth = /* @__PURE__ */ state("");
	let moveMoneySourceAvailable = /* @__PURE__ */ state(0);
	let moveMoneyTargetRect = /* @__PURE__ */ state(null);
	let activeMoveMoneyElement = /* @__PURE__ */ state(null);
	function openMoveMoneyModal(categoryId, categoryName, monthStr, availableVal, targetElement) {
		set(activeRtaPopupMonth, null);
		set(showTxModal, false);
		set(moveMoneySourceCatId, categoryId, true);
		set(moveMoneySourceCatName, categoryName, true);
		set(moveMoneyMonth, monthStr, true);
		set(moveMoneySourceAvailable, availableVal, true);
		set(moveMoneyTargetRect, targetElement ? targetElement.getBoundingClientRect() : null, true);
		set(activeMoveMoneyElement, targetElement || null, true);
		set(showMoveMoneyModal, true);
	}
	let showEditCategoryModal = /* @__PURE__ */ state(false);
	let editCategoryId = /* @__PURE__ */ state("");
	let editCategoryName = /* @__PURE__ */ state("");
	let editCategoryIsGroup = /* @__PURE__ */ state(false);
	let editCategoryIsHidden = /* @__PURE__ */ state(false);
	let editCategoryTargetRect = /* @__PURE__ */ state(null);
	function openEditCategoryModal(categoryId, categoryName, targetElement, isGroup = false, isHidden = false) {
		set(activeRtaPopupMonth, null);
		set(showTxModal, false);
		set(showMoveMoneyModal, false);
		set(showAddCategoryModal, false);
		set(editCategoryId, categoryId, true);
		set(editCategoryName, categoryName, true);
		set(editCategoryIsGroup, isGroup, true);
		set(editCategoryIsHidden, isHidden, true);
		set(editCategoryTargetRect, targetElement ? targetElement.getBoundingClientRect() : null, true);
		set(showEditCategoryModal, true);
	}
	let showAddCategoryModal = /* @__PURE__ */ state(false);
	let addCategoryGroupId = /* @__PURE__ */ state("");
	let addCategoryGroupName = /* @__PURE__ */ state("");
	let addCategoryTargetRect = /* @__PURE__ */ state(null);
	function openAddCategoryModal(groupId, groupName, targetElement) {
		set(activeRtaPopupMonth, null);
		set(showTxModal, false);
		set(showMoveMoneyModal, false);
		set(showEditCategoryModal, false);
		set(addCategoryGroupId, groupId, true);
		set(addCategoryGroupName, groupName, true);
		set(addCategoryTargetRect, targetElement ? targetElement.getBoundingClientRect() : null, true);
		set(showAddCategoryModal, true);
	}
	let showTxModal = /* @__PURE__ */ state(false);
	let selectedCategoryName = /* @__PURE__ */ state("");
	let selectedTxMonth = /* @__PURE__ */ state("");
	let selectedActivityVal = /* @__PURE__ */ state(0);
	let modalTransactions = /* @__PURE__ */ state(proxy([]));
	let isLoadingTransactions = /* @__PURE__ */ state(false);
	let targetRect = /* @__PURE__ */ state(null);
	let activeTargetElement = /* @__PURE__ */ state(null);
	let modalHeight = /* @__PURE__ */ state(0);
	let position = /* @__PURE__ */ user_derived(() => {
		if (!get(targetRect)) return {
			top: 0,
			left: 0,
			arrowLeft: 0,
			arrowPosition: "top"
		};
		const modalWidth = 520;
		const spacing = 12;
		const viewportWidth = typeof window !== "undefined" ? window.innerWidth : 1200;
		const buttonCenterX = get(targetRect).left + get(targetRect).width / 2;
		let left = buttonCenterX - modalWidth / 2;
		if (left < 16) left = 16;
		if (left + modalWidth > viewportWidth - 16) left = viewportWidth - modalWidth - 16;
		let arrowLeft = buttonCenterX - left;
		if (arrowLeft < 24) arrowLeft = 24;
		if (arrowLeft > modalWidth - 24) arrowLeft = modalWidth - 24;
		const spaceBelow = (typeof window !== "undefined" ? window.innerHeight : 800) - get(targetRect).bottom;
		const placeBelow = spaceBelow > 340 || spaceBelow > get(targetRect).top;
		let top = 0;
		let arrowPosition = "top";
		if (placeBelow) {
			top = get(targetRect).bottom + spacing;
			arrowPosition = "top";
		} else {
			top = get(targetRect).top - get(modalHeight) - spacing;
			arrowPosition = "bottom";
		}
		return {
			top,
			left,
			arrowLeft,
			arrowPosition
		};
	});
	async function openTransactionModal(id, name, monthStr, activityVal, isGroup = false, targetElement, includeScheduled = false) {
		set(activeRtaPopupMonth, null);
		if (emberSync.initPromise) await emberSync.initPromise;
		set(targetRect, targetElement ? targetElement.getBoundingClientRect() : null, true);
		set(activeTargetElement, targetElement || null, true);
		set(selectedCategoryName, name, true);
		set(selectedTxMonth, monthStr, true);
		set(selectedActivityVal, activityVal, true);
		set(showTxModal, true);
		set(isLoadingTransactions, true);
		set(modalTransactions, [], true);
		const yearMonth = monthStr.slice(0, 7);
		if (id === "uncategorized") {
			try {
				const curBudgetId = emberSync.activeBudgetId;
				const subtxs = curBudgetId ? await db.subtransactions.where("budget_id").equals(curBudgetId).toArray() : await db.subtransactions.toArray();
				const splitParentIds = new Set(subtxs.map((st) => st.transaction_id));
				const txsInMonth = curBudgetId ? await db.transactions.where("[budget_id+date]").between([curBudgetId, `${yearMonth}-01`], [curBudgetId, `${yearMonth}-31T23:59:59.999Z`]).toArray() : await db.transactions.where("date").between(`${yearMonth}-01`, `${yearMonth}-31T23:59:59.999Z`).toArray();
				const matchedIdsToFetch = txsInMonth.map((t) => t.matched_transaction_id).filter((id) => Boolean(id));
				const fetchedMatched = matchedIdsToFetch.length > 0 ? await db.transactions.bulkGet(matchedIdsToFetch) : [];
				const matchedTxsMap = new Map(fetchedMatched.filter(Boolean).map((t) => [t.id, t]));
				const txs = txsInMonth.filter((t) => {
					if (t.deleted || t.is_pending || t.source === "matched_pending" || t.source === "matched_import" || t.category_id || t.transfer_account_id || splitParentIds.has(t.id) || t.id.includes("_") && splitParentIds.has(t.id.split("_")[0])) return false;
					const meta = t.account_id ? emberSync.accountMeta[t.account_id] : null;
					if (meta && !meta.onBudget) return false;
					if (t.matched_transaction_id) {
						const matchedTx = matchedTxsMap.get(t.matched_transaction_id);
						if (matchedTx && (matchedTx.category_id || splitParentIds.has(matchedTx.id) || matchedTx.id.includes("_") && splitParentIds.has(matchedTx.id.split("_")[0]))) return false;
					}
					return true;
				});
				const uncatSubtxs = subtxs.filter((st) => !st.deleted && !st.category_id);
				const parentIds = [...new Set(uncatSubtxs.map((st) => st.transaction_id))];
				const parents = (await db.transactions.bulkGet(parentIds)).filter((p) => p !== void 0);
				const parentMap = new Map(parents.map((p) => [p.id, p]));
				const matchedSubTxs = uncatSubtxs.map((st) => {
					const parent = parentMap.get(st.transaction_id);
					if (!parent || !parent.date.startsWith(yearMonth) || parent.deleted || parent.is_pending || parent.source === "matched_pending") return null;
					const meta = parent.account_id ? emberSync.accountMeta[parent.account_id] : null;
					if (meta && !meta.onBudget) return null;
					const accountName = parent.accountName || parent.account_name || (parent.account_id ? emberSync.accounts[parent.account_id] || "Unknown Account" : "Unknown Account");
					return {
						id: parent.id,
						accountId: parent.account_id,
						accountName,
						date: parent.date,
						payee: parent.payee || "Split Transaction",
						memo: st.memo || parent.memo || "",
						amount: st.amount,
						isScheduled: false
					};
				}).filter((item) => item !== null);
				set(modalTransactions, [...txs.map((t) => {
					const accountName = t.accountName || t.account_name || (t.account_id ? emberSync.accounts[t.account_id] || "Unknown Account" : "Unknown Account");
					return {
						id: t.id,
						accountId: t.account_id,
						accountName,
						date: t.date,
						payee: t.payee || "Transaction",
						memo: t.memo || "",
						amount: t.amount,
						isScheduled: false
					};
				}), ...matchedSubTxs].sort((a, b) => b.date.localeCompare(a.date)), true);
			} catch (err) {
				console.warn("[Advanced Plan] IndexedDB uncategorized transaction query failed:", err);
			}
			if (get(modalTransactions).length === 0 && !budgetRepository.isEmberSyncMode) generateSimulatedTransactions(id, name, monthStr, activityVal, false);
			set(isLoadingTransactions, false);
			return;
		}
		let targetCategories = [];
		if (isGroup) targetCategories = getGroupCategories(id);
		else targetCategories = get(categories).filter((c) => c.category_id === id);
		const categoryIds = targetCategories.map((c) => c.category_id);
		try {
			const regularTxs = await db.transactions.where("category_id").anyOf(categoryIds).filter((t) => !t.deleted && !t.is_pending && !t.isPending && t.source !== "matched_pending" && t.source !== "matched_import" && t.date.startsWith(yearMonth)).toArray();
			const subTxs = await db.subtransactions.where("category_id").anyOf(categoryIds).filter((st) => !st.deleted).toArray();
			let matchedSubTxs = [];
			if (subTxs.length > 0) {
				const parentIds = [...new Set(subTxs.map((st) => st.transaction_id))];
				const parents = (await db.transactions.bulkGet(parentIds)).filter((p) => p !== void 0);
				const parentMap = new Map(parents.map((p) => [p.id, p]));
				matchedSubTxs = subTxs.map((st) => {
					const parent = parentMap.get(st.transaction_id);
					if (!parent || !parent.date.startsWith(yearMonth) || parent.source === "matched_pending") return null;
					let payeeName = parent.payee || "Split Transaction";
					if (isGroup) {
						const cat = get(categories).find((c) => c.category_id === st.category_id);
						if (cat) payeeName = `[${cat.name}] ${payeeName}`;
					}
					const accountName = parent.accountName || parent.account_name || (parent.account_id ? emberSync.accounts[parent.account_id] || "Unknown Account" : "Unknown Account");
					return {
						id: parent.id,
						accountId: parent.account_id,
						accountName,
						date: parent.date,
						payee: payeeName,
						memo: st.memo || parent.memo || "",
						amount: st.amount,
						isScheduled: false
					};
				}).filter((item) => item !== null);
			}
			const mappedRegularTxs = regularTxs.map((t) => {
				let payeeName = t.payee || "Transaction";
				if (isGroup) {
					const cat = get(categories).find((c) => c.category_id === t.category_id);
					if (cat) payeeName = `[${cat.name}] ${payeeName}`;
				}
				const accountName = t.accountName || t.account_name || (t.account_id ? emberSync.accounts[t.account_id] || "Unknown Account" : "Unknown Account");
				return {
					id: t.id,
					accountId: t.account_id,
					accountName,
					date: t.date,
					payee: payeeName,
					memo: t.memo || "",
					amount: t.amount,
					isScheduled: false
				};
			});
			let mappedSchedTxs = [];
			let matchedSchedSubTxs = [];
			if (settingsService.enableScheduledInActivity || includeScheduled) mappedSchedTxs = budgetRepository.scheduledTransactions.filter((tx) => !tx.deleted && !tx.is_deleted && categoryIds.includes(tx.category_id) && tx.date.startsWith(yearMonth)).map((t) => {
				let payeeName = t.payee || (t.isSubtransaction ? "Scheduled Split Transaction" : "Scheduled Transaction");
				if (isGroup) {
					const cat = get(categories).find((c) => c.category_id === t.category_id);
					if (cat) payeeName = `[${cat.name}] ${payeeName}`;
				}
				const accountName = t.account_id ? emberSync.accounts[t.account_id] || "Unknown Account" : "Unknown Account";
				return {
					id: t.id,
					accountId: t.account_id,
					accountName,
					date: t.date,
					payee: payeeName,
					memo: t.memo || "",
					amount: t.amount,
					isScheduled: true,
					parentTransactionId: t.transaction_id || null
				};
			});
			set(modalTransactions, [
				...mappedRegularTxs,
				...matchedSubTxs,
				...mappedSchedTxs,
				...matchedSchedSubTxs
			].sort((a, b) => b.date.localeCompare(a.date)), true);
		} catch (err) {
			console.warn("[Advanced Plan] IndexedDB transaction query failed:", err);
		}
		if (get(modalTransactions).length === 0 && !budgetRepository.isEmberSyncMode) generateSimulatedTransactions(id, name, monthStr, activityVal, isGroup);
		set(isLoadingTransactions, false);
	}
	function onTransactionClick(tx) {
		if (!tx.id) return;
		set(showTxModal, false);
		try {
			window.postMessage({
				namespace: "YNAB_EXT_DELTA_SYNC",
				type: "NAVIGATE_TO_TRANSACTION",
				payload: {
					accountId: tx.accountId || null,
					transactionId: tx.id
				}
			}, "*");
		} catch (err) {
			console.warn("[Advanced Plan] Failed to post navigation message:", err);
		}
	}
	function generateSimulatedTransactions(id, name, monthStr, activityVal, isGroup = false) {
		const txList = [];
		const absVal = Math.abs(activityVal);
		if (isGroup) {
			const groupCats = getGroupCategories(id);
			if (groupCats.length > 0) {
				let remainingVal = absVal;
				const activeCats = groupCats.filter(() => Math.random() > .3 || groupCats.length === 1);
				const targetCats = activeCats.length > 0 ? activeCats : [groupCats[0]];
				targetCats.forEach((cat, index) => {
					let catVal = 0;
					if (index === targetCats.length - 1) catVal = remainingVal;
					else {
						catVal = parseFloat((remainingVal * (.2 + Math.random() * .5)).toFixed(2));
						remainingVal = parseFloat((remainingVal - catVal).toFixed(2));
					}
					if (catVal > 0) generateCategorySimulatedTransactions(cat.name, monthStr, catVal).forEach((tx) => {
						txList.push({
							date: tx.date,
							payee: `[${cat.name}] ${tx.payee}`,
							memo: tx.memo,
							amount: tx.amount
						});
					});
				});
			}
		} else generateCategorySimulatedTransactions(name, monthStr, absVal).forEach((tx) => {
			txList.push({
				date: tx.date,
				payee: tx.payee,
				memo: tx.memo,
				amount: tx.amount
			});
		});
		const mockAccounts = [
			"Citi Custom Cash",
			"Citi CostCo Visa Card",
			"Citi Double Cash Card",
			"Cash",
			"Walmart OnePlus Card"
		];
		const finalSign = activityVal < 0 ? -1 : 1;
		set(modalTransactions, txList.map((tx, idx) => ({
			...tx,
			id: `mock-tx-${idx}`,
			accountId: `mock-acc-${idx % mockAccounts.length}`,
			accountName: mockAccounts[idx % mockAccounts.length],
			amount: Math.abs(tx.amount) * finalSign
		})).sort((a, b) => b.date.localeCompare(a.date)), true);
	}
	function generateCategorySimulatedTransactions(categoryName, monthStr, absVal) {
		const txList = [];
		const [year, month] = monthStr.split("-");
		const dayString = (day) => `${year}-${month}-${String(day).padStart(2, "0")}`;
		const catLower = categoryName.toLowerCase();
		let payees = [
			"General Retailer",
			"Online Merchant",
			"Corner Store"
		];
		let memos = [
			"Regular expense",
			"Monthly charge",
			"Uncategorized"
		];
		if (catLower.includes("groceries")) {
			payees = [
				"Whole Foods Market",
				"Kroger Supermarket",
				"Trader Joe's",
				"Local Farmers Market"
			];
			memos = [
				"Weekly grocery haul",
				"Stocking pantry",
				"Fresh produce",
				"Snacks & organic vegetables"
			];
		} else if (catLower.includes("electric") || catLower.includes("power") || catLower.includes("utility")) {
			payees = ["Metropolitan Electric Utility"];
			memos = ["Grid usage & service charge"];
		} else if (catLower.includes("water") || catLower.includes("sewer")) {
			payees = ["Municipal Water District"];
			memos = ["Water consumption billing"];
		} else if (catLower.includes("rent") || catLower.includes("mortgage")) {
			payees = ["Apex Property Holdings"];
			memos = ["Residential lease payment"];
		} else if (catLower.includes("internet") || catLower.includes("cable") || catLower.includes("phone")) {
			payees = ["Gigabit Fiber Broadband", "Apex Wireless"];
			memos = ["High-speed internet bill", "Unlimited cell plan service"];
		} else if (catLower.includes("auto") || catLower.includes("gas") || catLower.includes("fuel")) {
			payees = [
				"Shell Fueling Station",
				"ExxonMobil Store",
				"Chevron Gas"
			];
			memos = [
				"Fuel fill-up",
				"Premium unleaded auto fuel",
				"Highway toll recharge"
			];
		} else if (catLower.includes("dining") || catLower.includes("restaurants") || catLower.includes("food")) {
			payees = [
				"The Daily Grind Cafe",
				"Bella Italia Ristorante",
				"Tokyo Sushi Express",
				"UberEats Delivery"
			];
			memos = [
				"Morning espresso & bagel",
				"Dinner with client",
				"Sushi bento box lunch",
				"Weekend delivery order"
			];
		} else if (catLower.includes("medical") || catLower.includes("health") || catLower.includes("doctor")) {
			payees = [
				"Walgreens Pharmacy",
				"Community Health Clinic",
				"Downtown Dental Care"
			];
			memos = [
				"Prescription refill",
				"Annual physical exam co-pay",
				"Routine dental cleaning"
			];
		} else if (catLower.includes("subs") || catLower.includes("software") || catLower.includes("netflix") || catLower.includes("spotify")) {
			payees = [
				"Netflix Inc.",
				"Spotify Premium",
				"GitHub Premium",
				"Google One Cloud"
			];
			memos = [
				"4K Family streaming service",
				"Unlimited audio music plan",
				"Developer premium organization seat",
				"1TB cloud storage flat rate"
			];
		}
		const numTransactions = absVal > 150 ? Math.floor(Math.random() * 2) + 2 : 1;
		let remaining = absVal;
		for (let i = 0; i < numTransactions; i++) {
			const date = dayString(Math.floor(Math.random() * 20) + 5);
			const payee = payees[i % payees.length];
			const memo = memos[Math.floor(Math.random() * memos.length)];
			let amount = 0;
			if (i === numTransactions - 1) amount = remaining;
			else {
				amount = parseFloat((remaining * (.25 + Math.random() * .4)).toFixed(2));
				remaining = parseFloat((remaining - amount).toFixed(2));
			}
			txList.push({
				date,
				payee,
				memo,
				amount
			});
		}
		return txList;
	}
	const targetStatusCache = /* @__PURE__ */ new Map();
	function getCellTargetStatus(category, monthStr) {
		const catId = category.category_id;
		const cacheKey = `${emberSync.activeBudgetId || ""}_${catId}_${monthStr}`;
		const b = get(budgetLookupMap).get(`${catId}_${monthStr}`);
		const prevMonth = getPreviousMonthStr(monthStr);
		const prevB = get(budgetLookupMap).get(`${catId}_${prevMonth}`);
		const creationB = category.goal_creation_month ? get(budgetLookupMap).get(`${catId}_${category.goal_creation_month}`) : null;
		const sig = `${category.goal_type}|${category.goal_target}|${category.goal_target_month}|${category.goal_creation_month}|${category.goal_cadence}|${category.goal_cadence_frequency}|${category.goal_day}|${category.goal_needs_whole_amount}|${category.group_id}|${b?.budgeted ?? 0}|${b?.activity ?? 0}|${b?.balance ?? 0}|${b?.goal_target ?? ""}|${b?.goal_under_funded ?? ""}|${b?.goal_percentage_complete ?? ""}|${b?.goal_snoozed_at ?? ""}|${prevB?.balance ?? 0}|${creationB?.balance ?? 0}`;
		const cached = targetStatusCache.get(cacheKey);
		if (cached && cached.sig === sig) return cached.value;
		if (targetStatusCache.size > 2e3) targetStatusCache.clear();
		const result = computeCellTargetStatus(category, monthStr);
		targetStatusCache.set(cacheKey, {
			sig,
			value: result
		});
		return result;
	}
	function computeCellTargetStatus(category, monthStr) {
		if (getGroupCompanionSettings(get(categories).filter((c) => c.group_id === category.group_id && !c.hidden && !c.deleted)).groupTargetType) return null;
		const { goal_type, goal_target, goal_creation_month, goal_target_month, goal_needs_whole_amount, goal_cadence, goal_cadence_frequency, goal_day, category_id } = category;
		if (!goal_type || goal_target === null || goal_target === void 0) {
			const budgetForMonth = get(budgetLookupMap).get(`${category_id}_${monthStr}`);
			return {
				isGroupTarget: false,
				goal_type: "NONE",
				goal_target: 0,
				isMet: true,
				percent: 0,
				isFutureGoal: false,
				isFullyFunded: true,
				assigned: budgetForMonth ? safeNum(budgetForMonth.budgeted) : 0,
				required: 0,
				needsMore: 0,
				goal_needs_whole_amount: false
			};
		}
		const budgetForMonth = get(budgetLookupMap).get(`${category_id}_${monthStr}`);
		if (budgetForMonth && budgetForMonth.goal_target !== void 0 && budgetForMonth.goal_target !== null) {
			const assigned = budgetForMonth ? safeNum(budgetForMonth.budgeted) : 0;
			const rawTargetVal = budgetForMonth.goal_target;
			const categoryTargetVal = typeof goal_target === "number" && !isNaN(goal_target) && goal_target > 0 ? goal_target : typeof goal_target === "string" ? parseFloat(goal_target) || 0 : 0;
			const rawUnderfunded = budgetForMonth.goal_under_funded ?? 0;
			const required = parseFloat((assigned + rawUnderfunded).toFixed(2));
			const underfunded = Math.max(0, parseFloat((required - assigned).toFixed(2)));
			const isMet = underfunded <= .005 || rawUnderfunded <= .005;
			const targetVal = rawTargetVal > 0 ? rawTargetVal : isMet ? categoryTargetVal : rawTargetVal;
			const rawPercent = budgetForMonth.goal_percentage_complete ?? 0;
			const percent = isMet && rawPercent === 0 ? 100 : rawPercent;
			const isDateBased = goal_target_month !== null && goal_target_month !== void 0;
			const isBalanceGoal = goal_type === "TB" || goal_type === "TBD" || goal_type === "NEED" && goal_needs_whole_amount === false && goal_needs_whole_amount !== null || goal_type === "NEED" && isDateBased;
			const isFullyFunded = isMet || percent >= 100;
			const creationBudget = goal_creation_month ? get(budgetLookupMap).get(`${category_id}_${goal_creation_month}`) : null;
			return {
				isGroupTarget: false,
				goal_type,
				goal_target: targetVal,
				goal_target_month,
				goal_needs_whole_amount,
				goal_day,
				goal_cadence,
				goal_cadence_frequency,
				creationBalance: creationBudget ? safeNum(creationBudget.balance) : 0,
				assigned,
				required,
				isMet,
				isOnTrack: isMet,
				isBalanceGoal,
				needsMore: underfunded,
				percent,
				isFullyFunded,
				isDateBased,
				isFutureGoal: isDateBased && goal_target_month ? monthStr.localeCompare(goal_target_month) < 0 : false
			};
		}
		const targetVal = typeof goal_target === "number" && !isNaN(goal_target) ? goal_target : typeof goal_target === "string" ? parseFloat(goal_target) || 0 : 0;
		if (goal_creation_month && typeof goal_creation_month === "string" && monthStr.localeCompare(goal_creation_month) < 0) return null;
		const assigned = budgetForMonth ? safeNum(budgetForMonth.budgeted) : 0;
		const activity = budgetForMonth ? safeNum(budgetForMonth.activity) : 0;
		const balance = budgetForMonth ? safeNum(budgetForMonth.balance) : 0;
		const prevMonth = getPreviousMonthStr(monthStr);
		const prevBudget = get(budgetLookupMap).get(`${category_id}_${prevMonth}`);
		const prevBalance = prevBudget ? safeNum(prevBudget.balance) : 0;
		let activeTargetMonthStr = goal_target_month;
		let isDateBased = false;
		let isFullyFunded = false;
		if (goal_cadence !== null && goal_cadence !== void 0 && goal_cadence > 0 && goal_target_month && typeof goal_target_month === "string") {
			const cadenceMonths = getCadenceMonths(goal_cadence, goal_cadence_frequency);
			const [selY, selM] = monthStr.split("-").map(Number);
			const [tgtY, tgtM] = goal_target_month.split("-").map(Number);
			if (!isNaN(selY) && !isNaN(selM) && !isNaN(tgtY) && !isNaN(tgtM)) {
				let recurY = tgtY;
				let recurM = tgtM;
				while ((recurY - selY) * 12 + (recurM - selM) < 0) {
					recurM += cadenceMonths;
					while (recurM > 12) {
						recurM -= 12;
						recurY += 1;
					}
				}
				activeTargetMonthStr = `${recurY}-${String(recurM).padStart(2, "0")}-01`;
			}
		}
		let required = 0;
		if (targetVal !== null && targetVal !== void 0) {
			if (activeTargetMonthStr && typeof activeTargetMonthStr === "string") {
				const [selY, selM] = monthStr.split("-").map(Number);
				const [tgtY, tgtM] = activeTargetMonthStr.split("-").map(Number);
				if (!isNaN(selY) && !isNaN(selM) && !isNaN(tgtY) && !isNaN(tgtM)) {
					isDateBased = true;
					let diffMonths = (tgtY - selY) * 12 + (tgtM - selM) + 1;
					if (diffMonths < 1) diffMonths = 1;
					if (goal_type === "NEED") {
						const cadenceMonths = getCadenceMonths(goal_cadence, goal_cadence_frequency);
						const cycleStartMonth = getCycleStartMonth(activeTargetMonthStr, cadenceMonths);
						let cycleStartingRollover = 0;
						if (!goal_needs_whole_amount) if (cycleStartMonth === monthStr) cycleStartingRollover = Math.max(0, balance - assigned - activity);
						else {
							const prevCycleMonth = getPreviousMonthStr(cycleStartMonth);
							const prevCycleBudget = get(budgetLookupMap).get(`${category_id}_${prevCycleMonth}`);
							cycleStartingRollover = prevCycleBudget ? safeNum(prevCycleBudget.balance) : 0;
						}
						let assignedPrior = 0;
						let currentLoopMonth = cycleStartMonth;
						while (currentLoopMonth.localeCompare(monthStr) < 0) {
							const loopBudget = get(budgetLookupMap).get(`${category_id}_${currentLoopMonth}`);
							assignedPrior += loopBudget ? safeNum(loopBudget.budgeted) : 0;
							currentLoopMonth = getNextMonthStr(currentLoopMonth);
						}
						const fundedSoFar = cycleStartingRollover + assignedPrior;
						const remainingToFund = Math.max(0, targetVal - fundedSoFar);
						required = parseFloat((remainingToFund / diffMonths).toFixed(2));
						isFullyFunded = Math.round((fundedSoFar + assigned) * 100) >= Math.round(targetVal * 100);
					} else {
						const currentRollover = diffMonths === 1 ? Math.max(0, balance - assigned - activity) : prevBalance;
						const neededAmount = Math.max(0, targetVal - (currentRollover + activity));
						required = parseFloat((neededAmount / diffMonths).toFixed(2));
						isFullyFunded = Math.round((currentRollover + activity + assigned) * 100) >= Math.round(targetVal * 100);
					}
				}
			}
			if (!isDateBased) {
				const currentRollover = Math.max(0, balance - assigned - activity);
				switch (goal_type) {
					case "MF":
						required = targetVal;
						break;
					case "NEED":
						if (goal_needs_whole_amount) required = targetVal;
						else required = Math.max(0, targetVal - currentRollover);
						break;
					case "TB":
					case "TBD":
						required = Math.max(0, targetVal - (currentRollover + activity));
						break;
				}
				required = parseFloat(required.toFixed(2));
				isFullyFunded = Math.round(assigned * 100) >= Math.round(required * 100);
			}
		}
		const hasTarget = !!(goal_type && targetVal !== null && targetVal !== void 0 && targetVal > 0);
		const isBalanceGoal = goal_type === "TB" || goal_type === "TBD" || goal_type === "NEED" && goal_needs_whole_amount === false && goal_needs_whole_amount !== null || goal_type === "NEED" && isDateBased;
		const needsMore = Math.max(0, parseFloat((required - assigned).toFixed(2)));
		const nativeUnderFunded = get(budgetLookupMap).get(`${category_id}_${monthStr}`)?.goal_under_funded ?? null;
		const isMet = nativeUnderFunded !== null ? nativeUnderFunded <= .005 || Math.round(assigned * 100) >= Math.round(required * 100) : Math.round(assigned * 100) >= Math.round(required * 100);
		const isOnTrack = isMet;
		const percent = isBalanceGoal ? targetVal && targetVal > 0 ? Math.min(100, Math.round(balance / targetVal * 100)) : 0 : required > 0 ? Math.min(100, Math.round(assigned / required * 100)) : 0;
		const creationBudget = goal_creation_month ? get(budgetLookupMap).get(`${category_id}_${goal_creation_month}`) : null;
		const creationBalance = creationBudget ? safeNum(creationBudget.balance) : 0;
		return {
			hasTarget,
			isGroupTarget: false,
			goal_type,
			goal_target: targetVal,
			goal_target_month: activeTargetMonthStr,
			goal_needs_whole_amount,
			goal_day,
			goal_cadence,
			goal_cadence_frequency,
			creationBalance,
			assigned,
			balance,
			required,
			isMet,
			isOnTrack,
			isBalanceGoal,
			needsMore,
			percent,
			isFullyFunded,
			isDateBased,
			isFutureGoal: isDateBased && monthStr.localeCompare(activeTargetMonthStr || "") < 0
		};
	}
	function getOrdinal(day) {
		const s = [
			"th",
			"st",
			"nd",
			"rd"
		];
		const v = day % 100;
		return day + (s[(v - 20) % 10] || s[v] || s[0]);
	}
	function getTargetInspectorTexts(status) {
		const goalType = status.goal_type;
		const targetVal = status.goal_target;
		const needsWhole = !!status.goal_needs_whole_amount;
		const targetMonth = status.goal_target_month;
		const goalDay = status.goal_day;
		const goalCadence = status.goal_cadence ?? 1;
		const goalFreq = status.goal_cadence_frequency ?? 1;
		const formatted = `${targetVal < 0 ? "-" : ""}$${formatCurrency(Math.abs(targetVal))}`;
		let behavior = "";
		let byDate = "";
		if (get(categories).find((c) => c.category_id === status.category_id)?.type === "creditCardPayment") {
			if (goalType === "TBD" && targetMonth) {
				behavior = "Pay Off Balance";
				byDate = `By ${formatMonthHeader(targetMonth)}`;
			} else {
				behavior = `Pay ${formatted} Each Month`;
				byDate = "Credit Card Payoff Goal";
			}
			return {
				behavior,
				byDate
			};
		}
		if (goalType === "TB") {
			behavior = `Have a Balance of ${formatted}`;
			byDate = "Target Balance";
			return {
				behavior,
				byDate
			};
		}
		if (goalType === "TBD") {
			behavior = `Have a Balance of ${formatted}`;
			byDate = targetMonth ? `By ${formatMonthHeader(targetMonth)}` : "Target Balance";
			return {
				behavior,
				byDate
			};
		}
		const action = needsWhole ? "Set Aside Another" : "Refill Up To";
		if (goalCadence === 2) {
			const dayName = goalDay !== null && goalDay !== void 0 && goalDay >= 0 && goalDay <= 6 ? [
				"Sunday",
				"Monday",
				"Tuesday",
				"Wednesday",
				"Thursday",
				"Friday",
				"Saturday"
			][goalDay] : "";
			behavior = `${action} ${formatted} ${goalFreq > 1 ? `Every ${goalFreq} Weeks` : "Each Week"}`;
			byDate = dayName ? `Every ${dayName}` : "Weekly Goal";
		} else if (goalCadence === 1) {
			behavior = `${action} ${formatted} ${goalFreq > 1 ? `Every ${goalFreq} Months` : "Each Month"}`;
			byDate = `By the ${getOrdinal(goalDay !== null && goalDay !== void 0 && goalDay > 0 ? goalDay : 1)} of the Month`;
		} else if (goalCadence === 12) {
			behavior = `${action} ${formatted} ${goalFreq > 1 ? `Every ${goalFreq} Years` : "Each Year"}`;
			byDate = targetMonth ? `By the end of ${formatMonthHeader(targetMonth)}` : "Yearly Goal";
		} else if (goalCadence === 13) {
			behavior = `${action} ${formatted} ${goalFreq > 1 ? `Every ${goalFreq} Years` : "Every Year"}`;
			byDate = "Multi-Year Goal";
		} else {
			behavior = `${action} ${formatted} Every ${goalCadence} ${goalCadence === 1 ? "Month" : "Months"}`;
			byDate = targetMonth ? `By the end of ${formatMonthHeader(targetMonth)}` : "Multi-Month Goal";
		}
		return {
			behavior,
			byDate
		};
	}
	function getAvailablePillClass(balance, tStatus, isSnoozed) {
		if (balance < -.005) return "negative";
		const hasTarget = tStatus?.hasTarget ?? !!(tStatus?.goal_type && (tStatus?.goal_target ?? 0) > 0);
		if (hasTarget && !isSnoozed) {
			if (!(tStatus.isOnTrack ?? tStatus.isMet ?? (tStatus.needsMore ?? 0) <= .005)) return "cautious goal";
		}
		if (hasTarget) return "positive goal";
		if (balance > .005) return "positive";
		return "zero";
	}
	function getAvailableTooltipText(category, budget, tStatus, monthStr) {
		const formattedBalance = budget.balance < 0 ? `-$${formatCurrency(Math.abs(budget.balance))}` : `$${formatCurrency(budget.balance)}`;
		if (tStatus === null) return formattedBalance;
		const totalGoal = category.goal_target ?? 0;
		const numerator = tStatus.goal_type === "MF" ? budget.budgeted : tStatus.goal_type === "NEED" ? Math.max(0, budget.balance - budget.activity) : budget.balance;
		const isCompleted = (totalGoal > 0 ? numerator / totalGoal * 100 : 0) >= 99.99;
		const isSnoozed = !!budget?.goal_snoozed_at;
		let desc = "";
		if (isCompleted) {
			if (tStatus.goal_type === "MF") desc = `You've funded your $${formatCurrency(totalGoal)} target for the month!`;
			else if (tStatus.goal_type === "NEED") desc = tStatus.isDateBased ? `You've funded your $${formatCurrency(totalGoal)} target!` : `You've funded your $${formatCurrency(totalGoal)} target for the month!`;
			else if (tStatus.goal_type === "TB" || tStatus.goal_type === "TBD") desc = `You've reached your $${formatCurrency(totalGoal)} target balance!`;
		} else if (isSnoozed) desc = `Target snoozed for the month.`;
		else if (tStatus.needsMore > 0) {
			if (tStatus.goal_type === "MF") desc = `Assign another $${formatCurrency(tStatus.needsMore)} to fund your $${formatCurrency(totalGoal)} target for the month.`;
			else if (tStatus.goal_type === "NEED") desc = tStatus.isDateBased ? `Assign another $${formatCurrency(tStatus.needsMore)} to stay on track for your $${formatCurrency(totalGoal)} target.` : `Assign another $${formatCurrency(tStatus.needsMore)} to fund your $${formatCurrency(totalGoal)} target for the month.`;
			else if (tStatus.goal_type === "TB") desc = `Assign another $${formatCurrency(tStatus.needsMore)} to reach your $${formatCurrency(totalGoal)} target balance.`;
			else if (tStatus.goal_type === "TBD") desc = `Assign another $${formatCurrency(tStatus.needsMore)} to stay on track for your $${formatCurrency(totalGoal)} target balance.`;
		} else desc = tStatus.isDateBased && tStatus.goal_target_month ? `You're on track to fund your $${formatCurrency(totalGoal)} target by ${formatMonthHeader(tStatus.goal_target_month)}.` : `You're on track to fund your $${formatCurrency(totalGoal)} target.`;
		return desc ? `${formattedBalance} ${desc}` : formattedBalance;
	}
	function getPreviousMonthStr(monthStr) {
		const [yStr, mStr, dStr] = monthStr.split("-");
		let y = parseInt(yStr);
		let m = parseInt(mStr);
		m--;
		if (m < 1) {
			m = 12;
			y--;
		}
		return dStr !== void 0 ? `${y}-${String(m).padStart(2, "0")}-01` : `${y}-${String(m).padStart(2, "0")}`;
	}
	function getNextMonthStr(monthStr) {
		const [yStr, mStr, dStr] = monthStr.split("-");
		let y = parseInt(yStr);
		let m = parseInt(mStr);
		m++;
		if (m > 12) {
			m = 1;
			y++;
		}
		return dStr !== void 0 ? `${y}-${String(m).padStart(2, "0")}-01` : `${y}-${String(m).padStart(2, "0")}`;
	}
	function getCadenceMonths(goal_cadence, goal_cadence_frequency) {
		const cadence = goal_cadence ?? 1;
		const frequency = goal_cadence_frequency ?? 1;
		if (cadence >= 3 && cadence <= 12 || cadence === 14) return cadence;
		if (cadence === 13) return 12 * frequency;
		if (cadence === 1 || cadence === 2) return 1 * frequency;
		if (cadence === 0) return 12 * frequency;
		return (cadence || 12) * frequency;
	}
	function getCycleStartMonth(targetMonthStr, cadenceMonths) {
		const [yStr, mStr] = targetMonthStr.split("-");
		let y = parseInt(yStr);
		let m = parseInt(mStr);
		m -= cadenceMonths - 1;
		while (m < 1) {
			m += 12;
			y--;
		}
		return `${y}-${String(m).padStart(2, "0")}-01`;
	}
	function getTrailing12Months(monthStr) {
		const monthsList = [];
		let current = monthStr;
		for (let i = 0; i < 12; i++) {
			current = getPreviousMonthStr(current);
			monthsList.push(current);
		}
		return monthsList;
	}
	function calculateAutoAssign(catId, monthStr, option) {
		const category = get(categories).find((c) => c.category_id === catId);
		if (!category) return 0;
		const prevMonth = getPreviousMonthStr(monthStr);
		if (option === "reset_assigned") return 0;
		if (option === "reset_available") {
			const prevBudget = get(budgetLookupMap).get(`${catId}_${prevMonth}`);
			const prevBalance = prevBudget ? safeNum(prevBudget.balance) : 0;
			const currBudget = get(budgetLookupMap).get(`${catId}_${monthStr}`);
			const activity = currBudget ? safeNum(currBudget.activity) : 0;
			return parseFloat((-(prevBalance + activity)).toFixed(2));
		}
		if (option === "reduce_overfunding") {
			const { goal_type, goal_target, goal_creation_month, goal_target_month, goal_needs_whole_amount, goal_cadence, goal_cadence_frequency } = category;
			if (!goal_type || goal_target === null || goal_target === void 0) return 0;
			const targetVal = typeof goal_target === "number" && !isNaN(goal_target) ? goal_target : typeof goal_target === "string" ? parseFloat(goal_target) || 0 : 0;
			if (goal_creation_month && typeof goal_creation_month === "string" && monthStr.localeCompare(goal_creation_month) < 0) return 0;
			const prevBudget = get(budgetLookupMap).get(`${catId}_${prevMonth}`);
			const prevBalance = prevBudget ? safeNum(prevBudget.balance) : 0;
			const currBudget = get(budgetLookupMap).get(`${catId}_${monthStr}`);
			const activity = currBudget ? safeNum(currBudget.activity) : 0;
			const budgeted = currBudget ? safeNum(currBudget.budgeted) : 0;
			const balance = currBudget ? safeNum(currBudget.balance) : 0;
			let activeTargetMonthStr = goal_target_month;
			if (goal_cadence !== null && goal_cadence !== void 0 && goal_cadence > 0 && goal_target_month && typeof goal_target_month === "string") {
				const cadenceMonths = getCadenceMonths(goal_cadence, goal_cadence_frequency);
				const [selY, selM] = monthStr.split("-").map(Number);
				const [tgtY, tgtM] = goal_target_month.split("-").map(Number);
				if (!isNaN(selY) && !isNaN(selM) && !isNaN(tgtY) && !isNaN(tgtM)) {
					let recurY = tgtY;
					let recurM = tgtM;
					while ((recurY - selY) * 12 + (recurM - selM) < 0) {
						recurM += cadenceMonths;
						while (recurM > 12) {
							recurM -= 12;
							recurY += 1;
						}
					}
					activeTargetMonthStr = `${recurY}-${String(recurM).padStart(2, "0")}-01`;
				}
			}
			let required = 0;
			let isDateBased = false;
			if (activeTargetMonthStr && typeof activeTargetMonthStr === "string") {
				const [selY, selM] = monthStr.split("-").map(Number);
				const [tgtY, tgtM] = activeTargetMonthStr.split("-").map(Number);
				if (!isNaN(selY) && !isNaN(selM) && !isNaN(tgtY) && !isNaN(tgtM)) {
					isDateBased = true;
					let diffMonths = (tgtY - selY) * 12 + (tgtM - selM) + 1;
					if (diffMonths < 1) diffMonths = 1;
					if (goal_type === "NEED") {
						const cadenceMonths = getCadenceMonths(goal_cadence, goal_cadence_frequency);
						const cycleStartMonth = getCycleStartMonth(activeTargetMonthStr, cadenceMonths);
						let cycleStartingRollover = 0;
						if (!goal_needs_whole_amount) if (cycleStartMonth === monthStr) cycleStartingRollover = Math.max(0, balance - budgeted - activity);
						else {
							const prevCycleMonth = getPreviousMonthStr(cycleStartMonth);
							const prevCycleBudget = get(budgetLookupMap).get(`${catId}_${prevCycleMonth}`);
							cycleStartingRollover = prevCycleBudget ? safeNum(prevCycleBudget.balance) : 0;
						}
						let assignedPrior = 0;
						let currentLoopMonth = cycleStartMonth;
						while (currentLoopMonth.localeCompare(monthStr) < 0) {
							const loopBudget = get(budgetLookupMap).get(`${catId}_${currentLoopMonth}`);
							assignedPrior += loopBudget ? safeNum(loopBudget.budgeted) : 0;
							currentLoopMonth = getNextMonthStr(currentLoopMonth);
						}
						const fundedSoFar = cycleStartingRollover + assignedPrior;
						const remainingToFund = Math.max(0, targetVal - fundedSoFar);
						required = parseFloat((remainingToFund / diffMonths).toFixed(2));
					} else {
						const currentRollover = diffMonths === 1 ? Math.max(0, balance - budgeted - activity) : prevBalance;
						const neededAmount = Math.max(0, targetVal - (currentRollover + activity));
						required = parseFloat((neededAmount / diffMonths).toFixed(2));
					}
				}
			}
			if (!isDateBased) {
				const currentRollover = Math.max(0, balance - budgeted - activity);
				switch (goal_type) {
					case "MF":
						required = targetVal;
						break;
					case "NEED":
						if (goal_needs_whole_amount) required = targetVal;
						else required = Math.max(0, targetVal - currentRollover);
						break;
					case "TB":
					case "TBD":
						required = Math.max(0, targetVal - (currentRollover + activity));
						break;
					default:
						required = 0;
						break;
				}
				required = parseFloat(required.toFixed(2));
			}
			return parseFloat(Math.max(0, budgeted - required).toFixed(2));
		}
		if (option === "underfunded") {
			const { goal_type, goal_target, goal_creation_month, goal_target_month, goal_needs_whole_amount, goal_cadence, goal_cadence_frequency } = category;
			if (!goal_type || goal_target === null || goal_target === void 0) return 0;
			const targetVal = typeof goal_target === "number" && !isNaN(goal_target) ? goal_target : typeof goal_target === "string" ? parseFloat(goal_target) || 0 : 0;
			if (goal_creation_month && typeof goal_creation_month === "string" && monthStr.localeCompare(goal_creation_month) < 0) return 0;
			const prevBudget = get(budgetLookupMap).get(`${catId}_${prevMonth}`);
			const prevBalance = prevBudget ? safeNum(prevBudget.balance) : 0;
			const currBudget = get(budgetLookupMap).get(`${catId}_${monthStr}`);
			const activity = currBudget ? safeNum(currBudget.activity) : 0;
			const budgeted = currBudget ? safeNum(currBudget.budgeted) : 0;
			const balance = currBudget ? safeNum(currBudget.balance) : 0;
			let activeTargetMonthStr = goal_target_month;
			if (goal_cadence !== null && goal_cadence !== void 0 && goal_cadence > 0 && goal_target_month && typeof goal_target_month === "string") {
				const cadenceMonths = getCadenceMonths(goal_cadence, goal_cadence_frequency);
				const [selY, selM] = monthStr.split("-").map(Number);
				const [tgtY, tgtM] = goal_target_month.split("-").map(Number);
				if (!isNaN(selY) && !isNaN(selM) && !isNaN(tgtY) && !isNaN(tgtM)) {
					let recurY = tgtY;
					let recurM = tgtM;
					while ((recurY - selY) * 12 + (recurM - selM) < 0) {
						recurM += cadenceMonths;
						while (recurM > 12) {
							recurM -= 12;
							recurY += 1;
						}
					}
					activeTargetMonthStr = `${recurY}-${String(recurM).padStart(2, "0")}-01`;
				}
			}
			let required = 0;
			let isDateBased = false;
			if (activeTargetMonthStr && typeof activeTargetMonthStr === "string") {
				const [selY, selM] = monthStr.split("-").map(Number);
				const [tgtY, tgtM] = activeTargetMonthStr.split("-").map(Number);
				if (!isNaN(selY) && !isNaN(selM) && !isNaN(tgtY) && !isNaN(tgtM)) {
					isDateBased = true;
					let diffMonths = (tgtY - selY) * 12 + (tgtM - selM) + 1;
					if (diffMonths < 1) diffMonths = 1;
					if (goal_type === "NEED") {
						const cadenceMonths = getCadenceMonths(goal_cadence, goal_cadence_frequency);
						const cycleStartMonth = getCycleStartMonth(activeTargetMonthStr, cadenceMonths);
						let cycleStartingRollover = 0;
						if (!goal_needs_whole_amount) if (cycleStartMonth === monthStr) cycleStartingRollover = Math.max(0, balance - budgeted - activity);
						else {
							const prevCycleMonth = getPreviousMonthStr(cycleStartMonth);
							const prevCycleBudget = get(budgetLookupMap).get(`${catId}_${prevCycleMonth}`);
							cycleStartingRollover = prevCycleBudget ? safeNum(prevCycleBudget.balance) : 0;
						}
						let assignedPrior = 0;
						let currentLoopMonth = cycleStartMonth;
						while (currentLoopMonth.localeCompare(monthStr) < 0) {
							const loopBudget = get(budgetLookupMap).get(`${catId}_${currentLoopMonth}`);
							assignedPrior += loopBudget ? safeNum(loopBudget.budgeted) : 0;
							currentLoopMonth = getNextMonthStr(currentLoopMonth);
						}
						const fundedSoFar = cycleStartingRollover + assignedPrior;
						const remainingToFund = Math.max(0, targetVal - fundedSoFar);
						required = parseFloat((remainingToFund / diffMonths).toFixed(2));
					} else {
						const currentRollover = diffMonths === 1 ? Math.max(0, balance - budgeted - activity) : prevBalance;
						const neededAmount = Math.max(0, targetVal - (currentRollover + activity));
						required = parseFloat((neededAmount / diffMonths).toFixed(2));
					}
				}
			}
			if (!isDateBased) {
				const currentRollover = Math.max(0, balance - budgeted - activity);
				switch (goal_type) {
					case "MF":
						required = targetVal;
						break;
					case "NEED":
						if (goal_needs_whole_amount) required = targetVal;
						else required = Math.max(0, targetVal - currentRollover);
						break;
					case "TB":
					case "TBD":
						required = Math.max(0, targetVal - (currentRollover + activity));
						break;
					default:
						required = 0;
						break;
				}
				required = parseFloat(required.toFixed(2));
			}
			return parseFloat(Math.max(0, required - budgeted).toFixed(2));
		}
		if (option === "assigned_last") {
			const prevBudget = get(budgetLookupMap).get(`${catId}_${prevMonth}`);
			return prevBudget ? safeNum(prevBudget.budgeted) : 0;
		}
		if (option === "spent_last") {
			const prevBudget = get(budgetLookupMap).get(`${catId}_${prevMonth}`);
			return prevBudget ? safeNum(Math.abs(safeNum(prevBudget.activity))) : 0;
		}
		if (option === "avg_assigned") {
			const trailing = getTrailing12Months(monthStr);
			const matched = get(monthlyBudgets).filter((b) => b.category_id === catId).filter((b) => trailing.includes(b.month));
			if (matched.length === 0) return 0;
			const sum = matched.reduce((acc, curr) => acc + (curr ? safeNum(curr.budgeted) : 0), 0);
			return parseFloat((sum / matched.length).toFixed(2));
		}
		if (option === "avg_spent") {
			const trailing = getTrailing12Months(monthStr);
			const matched = get(monthlyBudgets).filter((b) => b.category_id === catId).filter((b) => trailing.includes(b.month));
			if (matched.length === 0) return 0;
			const sum = matched.reduce((acc, curr) => acc + (curr ? safeNum(Math.abs(safeNum(curr.activity))) : 0), 0);
			return parseFloat((sum / matched.length).toFixed(2));
		}
		return 0;
	}
	let autoAssignOptionTotals = /* @__PURE__ */ state(proxy({
		underfunded: 0,
		assigned_last: 0,
		spent_last: 0,
		avg_assigned: 0,
		avg_spent: 0,
		reset_available: 0,
		reset_assigned: 0,
		reduce_overfunding: 0
	}));
	let isCalculatingTotals = /* @__PURE__ */ state(false);
	function calculateBulkAutoAssignTotal(catIds, month, option) {
		let total = 0;
		for (const catId of catIds) try {
			total += calculateAutoAssign(catId, month, option);
		} catch (e) {}
		return parseFloat(total.toFixed(2));
	}
	let headerAutoAssignTotals = /* @__PURE__ */ user_derived(() => {
		if (!get(activeAssignModalMonth)) return {
			underfunded: 0,
			assigned_last: 0,
			spent_last: 0,
			avg_assigned: 0,
			avg_spent: 0,
			reset_available: 0,
			reset_assigned: 0
		};
		const month = get(activeAssignModalMonth);
		const activeCats = get(categories).filter((c) => !c.hidden && !c.deleted && c.group_id !== "internal").map((c) => c.category_id);
		return {
			underfunded: calculateBulkAutoAssignTotal(activeCats, month, "underfunded"),
			assigned_last: calculateBulkAutoAssignTotal(activeCats, month, "assigned_last"),
			spent_last: calculateBulkAutoAssignTotal(activeCats, month, "spent_last"),
			avg_assigned: calculateBulkAutoAssignTotal(activeCats, month, "avg_assigned"),
			avg_spent: calculateBulkAutoAssignTotal(activeCats, month, "avg_spent"),
			reset_available: calculateBulkAutoAssignTotal(activeCats, month, "reset_available"),
			reset_assigned: calculateBulkAutoAssignTotal(activeCats, month, "reset_assigned")
		};
	});
	user_effect(() => {
		const month = get(selectedMonth);
		const catIds = get(selectedCategoryIds).size > 0 ? Array.from(get(selectedCategoryIds)) : get(selectedGroupId) ? get(categories).filter((c) => c.group_id === get(selectedGroupId) && !c.hidden && !c.deleted).map((c) => c.category_id) : [];
		get(categories);
		get(monthlyBudgets);
		if (month && catIds.length > 0) {
			set(isCalculatingTotals, true);
			let underfunded = calculateBulkAutoAssignTotal(catIds, month, "underfunded");
			const assigned_last = calculateBulkAutoAssignTotal(catIds, month, "assigned_last");
			const spent_last = calculateBulkAutoAssignTotal(catIds, month, "spent_last");
			const avg_assigned = calculateBulkAutoAssignTotal(catIds, month, "avg_assigned");
			const avg_spent = calculateBulkAutoAssignTotal(catIds, month, "avg_spent");
			const reset_available = calculateBulkAutoAssignTotal(catIds, month, "reset_available");
			const reset_assigned = calculateBulkAutoAssignTotal(catIds, month, "reset_assigned");
			let reduce_overfunding = calculateBulkAutoAssignTotal(catIds, month, "reduce_overfunding");
			if (get(selectedGroupId) && get(selectedCategoryIds).size === 0) {
				const groupCats = get(categories).filter((c) => c.group_id === get(selectedGroupId) && !c.hidden && !c.deleted);
				const groupSettings = getGroupCompanionSettings(groupCats);
				if (groupSettings.groupTargetType && groupSettings.groupTargetAmount !== null) {
					const currentlyAssigned = groupCats.reduce((sum, cat) => {
						const b = get(budgetLookupMap).get(`${cat.category_id}_${month}`);
						return sum + (b ? b.budgeted : 0);
					}, 0);
					underfunded = Math.max(0, groupSettings.groupTargetAmount - currentlyAssigned);
					reduce_overfunding = Math.max(0, currentlyAssigned - groupSettings.groupTargetAmount);
					underfunded = parseFloat(underfunded.toFixed(2));
					reduce_overfunding = parseFloat(reduce_overfunding.toFixed(2));
				} else {
					underfunded = 0;
					reduce_overfunding = 0;
				}
			}
			set(autoAssignOptionTotals, {
				underfunded,
				assigned_last,
				spent_last,
				avg_assigned,
				avg_spent,
				reset_available,
				reset_assigned,
				reduce_overfunding
			}, true);
			set(isCalculatingTotals, false);
		} else {
			set(autoAssignOptionTotals, {
				underfunded: 0,
				assigned_last: 0,
				spent_last: 0,
				avg_assigned: 0,
				avg_spent: 0,
				reset_available: 0,
				reset_assigned: 0,
				reduce_overfunding: 0
			}, true);
			set(isCalculatingTotals, false);
		}
	});
	function handleSelectCellRowClick(catId, monthStr) {
		set(isInspectorLoading, true);
		if (get(selectedMonth) !== monthStr) set(isTransitioningView, true);
		set(selectedMonth, monthStr, true);
		set(selectedCategoryIds, new Set([catId]), true);
		set(selectedGroupId, null);
		set(anchorMonthStr, monthStr, true);
		setTimeout(() => {
			if (get(selectedCategoryIds).size > 0 && get(selectedMonth) === monthStr) scrollToMonth(monthStr, "smooth");
		}, 50);
	}
	function handleSelectCell(catId, monthStr, checked) {
		if (checked) {
			set(isInspectorLoading, true);
			if (get(selectedMonth) !== monthStr) {
				set(isTransitioningView, true);
				set(selectedMonth, monthStr, true);
				set(selectedCategoryIds, new Set([catId]), true);
				set(selectedGroupId, null);
			} else {
				get(selectedCategoryIds).add(catId);
				set(selectedCategoryIds, new Set(get(selectedCategoryIds)), true);
				set(selectedGroupId, null);
			}
			set(anchorMonthStr, monthStr, true);
			setTimeout(() => {
				if (get(selectedCategoryIds).size > 0 && get(selectedMonth) === monthStr) scrollToMonth(monthStr, "smooth");
			}, 50);
		} else if (get(selectedMonth) === monthStr) {
			get(selectedCategoryIds).delete(catId);
			set(selectedCategoryIds, new Set(get(selectedCategoryIds)), true);
			if (get(selectedCategoryIds).size === 0 && !get(selectedGroupId)) set(selectedMonth, null);
		}
	}
	function handleSelectGroupCategories(groupId, monthStr, select) {
		const groupCats = get(categories).filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length === 0) return;
		set(isInspectorLoading, true);
		const isDifferentMonth = get(selectedMonth) !== monthStr;
		if (isDifferentMonth) set(isTransitioningView, true);
		set(selectedMonth, monthStr, true);
		set(selectedGroupId, null);
		const newSet = isDifferentMonth ? /* @__PURE__ */ new Set() : new Set(get(selectedCategoryIds));
		for (const cat of groupCats) if (select) newSet.add(cat.category_id);
		else newSet.delete(cat.category_id);
		set(selectedCategoryIds, newSet, true);
		set(anchorMonthStr, monthStr, true);
		if (get(selectedCategoryIds).size === 0) handleCancelSelection();
	}
	function handleSelectGroup(groupId, monthStr, checked) {
		if (isGroupBudgeted(groupId, monthStr)) {
			if (checked) handleSelectGroupInspector(groupId, monthStr);
			else if (get(selectedMonth) === monthStr && get(selectedGroupId) === groupId) handleCancelSelection();
		} else handleSelectGroupCategories(groupId, monthStr, checked);
	}
	async function handleUnlockGroup(groupId, monthStr, groupName) {
		await disableGroupBudget(groupId, monthStr, groupName);
		const groupCats = get(categories).filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length > 0) {
			set(isInspectorLoading, true);
			set(selectedMonth, monthStr, true);
			set(selectedGroupId, null);
			set(selectedCategoryIds, new Set(groupCats.map((c) => c.category_id)), true);
			set(anchorMonthStr, monthStr, true);
		} else handleCancelSelection();
	}
	function handleSelectAllMonth(monthStr, checked) {
		const visibleCats = getVisibleCategories();
		if (checked) {
			set(isInspectorLoading, true);
			if (get(selectedMonth) !== monthStr) set(isTransitioningView, true);
			set(selectedMonth, monthStr, true);
			set(selectedCategoryIds, new Set(visibleCats.map((c) => c.category_id)), true);
			set(selectedGroupId, null);
			set(anchorMonthStr, monthStr, true);
			setTimeout(() => {
				if (get(selectedCategoryIds).size > 0 && get(selectedMonth) === monthStr) scrollToMonth(monthStr, "smooth");
			}, 50);
		} else if (get(selectedMonth) === monthStr) {
			set(selectedCategoryIds, /* @__PURE__ */ new Set(), true);
			set(selectedMonth, null);
		}
	}
	let groupNoteText = /* @__PURE__ */ state("");
	let activeDraftGroupId = /* @__PURE__ */ state("");
	user_effect(() => {
		if (get(inspectorGroupId)) {
			const id = get(inspectorGroupId);
			if (get(activeDraftGroupId) !== id) {
				set(groupNoteText, getGroupCompanionSettings(get(categories).filter((c) => c.group_id === id && !c.hidden && !c.deleted)).groupNote || "", true);
				set(activeDraftGroupId, id, true);
			}
		} else {
			set(groupNoteText, "");
			set(activeDraftGroupId, "");
		}
	});
	let editingGroupTarget = /* @__PURE__ */ state(false);
	let isSavingTarget = /* @__PURE__ */ state(false);
	let groupTargetTypeInput = /* @__PURE__ */ state("none");
	let groupTargetAmountInput = /* @__PURE__ */ state("");
	async function saveGroupSettings(groupId, updates) {
		const groupCats = get(categories).filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length === 0) return;
		const historyUpdates = [];
		for (const cat of groupCats) {
			const parsed = parseCategoryNote(cat.note);
			const oldNote = cat.note;
			if (updates.note !== void 0) if (updates.note === null || updates.note === "") delete parsed.settings.groupNote;
			else parsed.settings.groupNote = updates.note;
			if (updates.targetType !== void 0) if (updates.targetType === null) {
				delete parsed.settings.groupTargetType;
				delete parsed.settings.groupTargetAmount;
				delete parsed.settings.groupTargetMonth;
				delete parsed.settings.groupTargetNeedsWholeAmount;
			} else {
				parsed.settings.groupTargetType = updates.targetType;
				if (updates.targetAmount !== void 0) parsed.settings.groupTargetAmount = updates.targetAmount;
				if (updates.targetMonth !== void 0) parsed.settings.groupTargetMonth = updates.targetMonth;
				if (updates.targetNeedsWhole !== void 0) parsed.settings.groupTargetNeedsWholeAmount = updates.targetNeedsWhole;
			}
			const finalNote = formatCategoryNote(parsed.userNote, parsed.settings) || null;
			if (finalNote !== oldNote) {
				historyUpdates.push({
					category_id: cat.category_id,
					month: "note",
					oldNote,
					newNote: finalNote,
					categoryName: cat.name
				});
				await syncManager.updateNote(cat.category_id, finalNote, cat.name);
			}
		}
		if (historyUpdates.length > 0) {
			let desc = "Update Group Settings";
			if (updates.note !== void 0) desc = `Edit Note for Group "${get(groups).find((g) => g.group_id === groupId)?.name || "Group"}"`;
			else if (updates.targetType !== void 0) if (updates.targetType === null) desc = `Delete Target for Group "${get(groups).find((g) => g.group_id === groupId)?.name || "Group"}"`;
			else desc = `Update Target for Group "${get(groups).find((g) => g.group_id === groupId)?.name || "Group"}"`;
			historyManager.pushAction({
				description: desc,
				updates: historyUpdates
			});
		}
	}
	function handleSelectGroupInspector(groupId, monthStr) {
		set(isInspectorLoading, true);
		if (get(selectedMonth) !== monthStr) set(isTransitioningView, true);
		set(selectedMonth, monthStr, true);
		set(selectedCategoryIds, /* @__PURE__ */ new Set(), true);
		set(selectedGroupId, groupId, true);
		set(anchorMonthStr, monthStr, true);
		setTimeout(() => {
			if (get(selectedGroupId) === groupId && get(selectedMonth) === monthStr) scrollToMonth(monthStr, "smooth");
		}, 50);
	}
	function handleCancelSelection() {
		set(selectedCategoryIds, /* @__PURE__ */ new Set(), true);
		set(selectedGroupId, null);
		set(selectedMonth, null);
		set(isSlidingClosed, false);
	}
	function isGroupChecked(groupId, monthStr) {
		if (get(selectedMonth) !== monthStr) return false;
		if (get(selectedGroupId) === groupId) return true;
		const groupCats = getGroupCategories(groupId);
		if (groupCats.length === 0) return false;
		return groupCats.every((c) => get(selectedCategoryIds).has(c.category_id));
	}
	function isGroupIndeterminate(groupId, monthStr) {
		if (get(selectedMonth) !== monthStr) return false;
		const groupCats = getGroupCategories(groupId);
		const count = groupCats.filter((c) => get(selectedCategoryIds).has(c.category_id)).length;
		return count > 0 && count < groupCats.length;
	}
	function isMonthChecked(monthStr) {
		if (get(selectedMonth) !== monthStr) return false;
		const visibleCats = getVisibleCategories();
		if (visibleCats.length === 0) return false;
		return visibleCats.every((c) => get(selectedCategoryIds).has(c.category_id));
	}
	async function runGroupAutoAssign(option) {
		if (!get(selectedMonth) || !get(selectedGroupId) || get(isAssigningInProgress)) return;
		set(isAssigningInProgress, true);
		const monthStr = get(selectedMonth);
		const groupId = get(selectedGroupId);
		const groupCats = get(categories).filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		const groupSettings = getGroupCompanionSettings(groupCats);
		if (option === "underfunded") {
			if (groupSettings.groupTargetType && groupSettings.groupTargetAmount !== null) {
				let currentlyAssigned = 0;
				groupCats.forEach((cat) => {
					const b = get(budgetLookupMap).get(`${cat.category_id}_${monthStr}`);
					if (b) currentlyAssigned += b.budgeted;
				});
				const amountNeeded = Math.max(0, groupSettings.groupTargetAmount - currentlyAssigned);
				if (amountNeeded > 0) {
					const newTotalBudget = currentlyAssigned + amountNeeded;
					const groupName = get(groups).find((g) => g.group_id === groupId)?.name || "Group";
					const updates = [];
					for (const cat of groupCats) {
						const oldBudget = get(budgetLookupMap).get(`${cat.category_id}_${monthStr}`)?.budgeted || 0;
						updates.push({
							category_id: cat.category_id,
							month: "note",
							oldNote: cat.note,
							categoryName: cat.name
						});
						updates.push({
							category_id: cat.category_id,
							month: monthStr,
							oldBudgeted: oldBudget,
							categoryName: cat.name
						});
					}
					await applyGroupBudgetAndDistribute(groupId, monthStr, newTotalBudget, groupName);
					for (const update of updates) if (update.month === "note") update.newNote = (await db.categories.get(update.category_id))?.note;
					else update.newBudgeted = get(budgetLookupMap).get(`${update.category_id}_${monthStr}`)?.budgeted || 0;
					historyManager.pushAction({
						description: `Group Target Auto-Assign "Underfunded" for "${groupName}" in ${formatMonthHeader(monthStr)}: +$${amountNeeded.toFixed(2)}`,
						updates
					});
				}
			}
			set(isAssigningInProgress, false);
			return;
		}
		if (option === "reduce_overfunding") {
			if (groupSettings.groupTargetType && groupSettings.groupTargetAmount !== null) {
				let currentlyAssigned = 0;
				groupCats.forEach((cat) => {
					const b = get(budgetLookupMap).get(`${cat.category_id}_${monthStr}`);
					if (b) currentlyAssigned += b.budgeted;
				});
				const overfunding = Math.max(0, currentlyAssigned - groupSettings.groupTargetAmount);
				if (overfunding > 0) {
					const newTotalBudget = currentlyAssigned - overfunding;
					const groupName = get(groups).find((g) => g.group_id === groupId)?.name || "Group";
					const updates = [];
					for (const cat of groupCats) {
						const oldBudget = get(budgetLookupMap).get(`${cat.category_id}_${monthStr}`)?.budgeted || 0;
						updates.push({
							category_id: cat.category_id,
							month: "note",
							oldNote: cat.note,
							categoryName: cat.name
						});
						updates.push({
							category_id: cat.category_id,
							month: monthStr,
							oldBudgeted: oldBudget,
							categoryName: cat.name
						});
					}
					await applyGroupBudgetAndDistribute(groupId, monthStr, newTotalBudget, groupName);
					for (const update of updates) if (update.month === "note") update.newNote = (await db.categories.get(update.category_id))?.note;
					else update.newBudgeted = get(budgetLookupMap).get(`${update.category_id}_${monthStr}`)?.budgeted || 0;
					historyManager.pushAction({
						description: `Group Target Auto-Assign "Reduce Overfunding" for "${groupName}" in ${formatMonthHeader(monthStr)}: -$${overfunding.toFixed(2)}`,
						updates
					});
				}
			}
			set(isAssigningInProgress, false);
			return;
		}
		const historyUpdates = [];
		const updatesToApply = [];
		for (const cat of groupCats) {
			const catId = cat.category_id;
			const assignedValue = calculateAutoAssign(catId, monthStr, option);
			let finalValue = assignedValue;
			if (option === "underfunded") {
				const currBudget = get(budgetLookupMap).get(`${catId}_${monthStr}`);
				const currentAmount = currBudget ? currBudget.budgeted : 0;
				finalValue = parseFloat((currentAmount + assignedValue).toFixed(2));
			} else if (option === "reduce_overfunding") {
				const currBudget = get(budgetLookupMap).get(`${catId}_${monthStr}`);
				const currentAmount = currBudget ? currBudget.budgeted : 0;
				finalValue = parseFloat((currentAmount - assignedValue).toFixed(2));
			}
			const currBudget = get(budgetLookupMap).get(`${catId}_${monthStr}`);
			const oldValue = currBudget ? currBudget.budgeted : 0;
			if (Math.abs(finalValue - oldValue) > .001) {
				const update = {
					category_id: catId,
					month: monthStr,
					oldBudgeted: oldValue,
					newBudgeted: finalValue,
					categoryName: cat.name
				};
				historyUpdates.push(update);
				updatesToApply.push({
					categoryId: catId,
					month: monthStr,
					newBudgeted: finalValue,
					categoryName: cat.name
				});
			}
		}
		if (updatesToApply.length > 0) await syncManager.bulkUpdateBudgets(updatesToApply);
		if (historyUpdates.length > 0) {
			const formattedOption = option.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
			historyManager.pushAction({
				description: `Group Auto-Assign "${formattedOption}" for ${historyUpdates.length} categories in ${formatMonthHeader(monthStr)}`,
				updates: historyUpdates
			});
			syncManager.addLog(`Group Auto-Assign completed for ${historyUpdates.length} categories in ${formatMonthHeader(monthStr)}!`, "success");
		}
		if (isGroupBudgeted(groupId, monthStr)) {
			let currentlyAssigned = 0;
			groupCats.forEach((cat) => {
				const b = get(budgetLookupMap).get(`${cat.category_id}_${monthStr}`);
				if (b) currentlyAssigned += b.budgeted;
			});
			const groupName = get(groups).find((g) => g.group_id === groupId)?.name || "Group";
			await enableGroupBudget(groupId, monthStr, currentlyAssigned, groupName);
		}
		set(isAssigningInProgress, false);
	}
	async function runAutoAssign(option) {
		if (!get(selectedMonth) || get(selectedCategoryIds).size === 0 || get(isAssigningInProgress)) return;
		set(isAssigningInProgress, true);
		const monthStr = get(selectedMonth);
		const catsToProcess = Array.from(get(selectedCategoryIds));
		const historyUpdates = [];
		const updatesToApply = [];
		try {
			syncManager.addLog(`Starting bulk Auto-Assign for ${catsToProcess.length} categories in ${formatMonthHeader(monthStr)} using "${option}"`, "info");
			for (const catId of catsToProcess) {
				const category = get(categories).find((c) => c.category_id === catId);
				if (!category) continue;
				if (isGroupBudgeted(category.group_id, monthStr)) continue;
				const assignedValue = calculateAutoAssign(catId, monthStr, option);
				let finalValue = assignedValue;
				if (option === "underfunded") {
					const currBudget = get(budgetLookupMap).get(`${catId}_${monthStr}`);
					const currentAmount = currBudget ? currBudget.budgeted : 0;
					finalValue = parseFloat((currentAmount + assignedValue).toFixed(2));
				} else if (option === "reduce_overfunding") {
					const currBudget = get(budgetLookupMap).get(`${catId}_${monthStr}`);
					const currentAmount = currBudget ? currBudget.budgeted : 0;
					finalValue = parseFloat((currentAmount - assignedValue).toFixed(2));
				}
				const currBudget = get(budgetLookupMap).get(`${catId}_${monthStr}`);
				const oldValue = currBudget ? currBudget.budgeted : 0;
				if (Math.abs(finalValue - oldValue) > .001) {
					historyUpdates.push({
						category_id: catId,
						month: monthStr,
						oldBudgeted: oldValue,
						newBudgeted: finalValue,
						categoryName: category.name
					});
					updatesToApply.push({
						categoryId: catId,
						month: monthStr,
						newBudgeted: finalValue,
						categoryName: category.name
					});
				}
			}
			if (updatesToApply.length > 0) await syncManager.bulkUpdateBudgets(updatesToApply);
			if (historyUpdates.length > 0) {
				const formattedOption = option.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
				historyManager.pushAction({
					description: `Bulk Auto-Assign "${formattedOption}" for ${historyUpdates.length} categories in ${formatMonthHeader(monthStr)}`,
					updates: historyUpdates
				});
			}
			syncManager.addLog(`Bulk Auto-Assign completed for ${catsToProcess.length} categories in ${formatMonthHeader(monthStr)}!`, "success");
		} catch (err) {
			syncManager.addLog(`Auto-Assign error: ${err.message}`, "error");
		} finally {
			set(isAssigningInProgress, false);
		}
	}
	async function runMonthAutoAssign(monthStr, option) {
		if (get(isAssigningInProgress)) return;
		set(isAssigningInProgress, true);
		set(activeAssignModalMonth, null);
		const catsToProcess = get(categories).filter((c) => !c.hidden && !c.deleted && c.group_id !== "internal").map((c) => c.category_id);
		const historyUpdates = [];
		const updatesToApply = [];
		try {
			syncManager.addLog(`Starting header Auto-Assign for ${catsToProcess.length} categories in ${formatMonthHeader(monthStr)} using "${option}"`, "info");
			for (const catId of catsToProcess) {
				const category = get(categories).find((c) => c.category_id === catId);
				if (!category) continue;
				if (isGroupBudgeted(category.group_id, monthStr)) continue;
				const assignedValue = calculateAutoAssign(catId, monthStr, option);
				let finalValue = assignedValue;
				if (option === "underfunded") {
					const currBudget = get(budgetLookupMap).get(`${catId}_${monthStr}`);
					const currentAmount = currBudget ? currBudget.budgeted : 0;
					finalValue = parseFloat((currentAmount + assignedValue).toFixed(2));
				}
				const currBudget = get(budgetLookupMap).get(`${catId}_${monthStr}`);
				const oldValue = currBudget ? currBudget.budgeted : 0;
				if (Math.abs(finalValue - oldValue) > .001) {
					historyUpdates.push({
						category_id: catId,
						month: monthStr,
						oldBudgeted: oldValue,
						newBudgeted: finalValue,
						categoryName: category.name
					});
					updatesToApply.push({
						categoryId: catId,
						month: monthStr,
						newBudgeted: finalValue,
						categoryName: category.name
					});
				}
			}
			if (updatesToApply.length > 0) await syncManager.bulkUpdateBudgets(updatesToApply);
			if (historyUpdates.length > 0) {
				const formattedOption = option.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
				historyManager.pushAction({
					description: `Header Auto-Assign "${formattedOption}" in ${formatMonthHeader(monthStr)}: ${historyUpdates.length} categories`,
					updates: historyUpdates
				});
			}
			syncManager.addLog(`Header Auto-Assign completed for ${catsToProcess.length} categories in ${formatMonthHeader(monthStr)}!`, "success");
		} catch (err) {
			syncManager.addLog(`Header Auto-Assign error: ${err.message}`, "error");
		} finally {
			set(isAssigningInProgress, false);
		}
	}
	var fragment = root_1();
	head("1uha8ag", ($$anchor) => {
		effect(() => {
			$document.title = "Advanced Plan for YNAB";
		});
	});
	event("mousedown", $window, handleWindowMousedownCapture, true);
	event("click", $window, (e) => {
		if (get(activeRtaPopupMonth) !== null) {
			if (!e.target.closest("[data-rta-container]")) set(activeRtaPopupMonth, null);
		}
		if (get(activeAssignModalMonth) !== null) {
			if (!e.target.closest("[data-rta-container]")) set(activeAssignModalMonth, null);
		}
		if (get(activeNoteModalMonth) !== null) {
			const target = e.target;
			if (!target.closest(".ynab-multimonth-note-popover") && !target.closest(".header-icon-button")) set(activeNoteModalMonth, null);
		}
		if (get(showThemeMenu)) {
			if (!e.target.closest("[data-theme-container]")) set(showThemeMenu, false);
		}
		if (get(showMonthPicker)) {
			if (!e.target.closest("[data-month-picker-container]")) set(showMonthPicker, false);
		}
		if (get(showTxModal)) {
			const target = e.target;
			if (!target.closest(".modal") && !target.closest(".budget-activity") && !target.closest(".budget-table-cell-activity")) set(showTxModal, false);
		}
		if (get(showMoveMoneyModal)) {
			const target = e.target;
			if (!target.closest(".modal") && !target.closest(".modal-budget-move-money") && !target.closest(".ynab-new-budget-available-number")) set(showMoveMoneyModal, false);
		}
		if (get(showEditCategoryModal)) {
			const target = e.target;
			if (!target.closest(".modal") && !target.closest(".modal-budget-edit-category") && !target.closest(".budget-table-cell-edit-category") && !target.closest(".inspector-category-edit")) set(showEditCategoryModal, false);
		}
		if (get(showAddCategoryModal)) {
			const target = e.target;
			if (!target.closest(".modal") && !target.closest(".modal-add-sub-category") && !target.closest(".budget-table-cell-add-category")) set(showAddCategoryModal, false);
		}
	});
	event("keydown", $window, (e) => {
		if ((e.ctrlKey || e.metaKey) && !e.altKey) {
			if (!(document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement)) {
				if (e.key.toLowerCase() === "z") if (e.shiftKey) {
					e.preventDefault();
					redo();
				} else {
					e.preventDefault();
					undo();
				}
				else if (e.key.toLowerCase() === "y") {
					e.preventDefault();
					redo();
				}
			}
		}
		if (e.key === "Escape") {
			if (get(showSettingsModal)) {
				e.preventDefault();
				set(showSettingsModal, false);
			} else if (get(showTxModal)) {
				e.preventDefault();
				set(showTxModal, false);
			} else if (get(showMoveMoneyModal)) {
				e.preventDefault();
				set(showMoveMoneyModal, false);
			} else if (get(showAddCategoryModal)) {
				e.preventDefault();
				set(showAddCategoryModal, false);
			} else if (get(showEditCategoryModal)) {
				e.preventDefault();
				set(showEditCategoryModal, false);
			} else if (get(activeNoteModalMonth) !== null) {
				e.preventDefault();
				set(activeNoteModalMonth, null);
			} else if (get(activeRtaPopupMonth) !== null) {
				e.preventDefault();
				set(activeRtaPopupMonth, null);
			} else if (get(activeAssignModalMonth) !== null) {
				e.preventDefault();
				set(activeAssignModalMonth, null);
			} else if (get(showThemeMenu)) {
				e.preventDefault();
				set(showThemeMenu, false);
			} else if (get(showMonthPicker)) {
				e.preventDefault();
				set(showMonthPicker, false);
			} else if (get(selectedCategoryIds).size > 0 || get(selectedGroupId) !== null) {
				e.preventDefault();
				handleCancelSelection();
				if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
			}
		}
	});
	var div = first_child(fragment);
	var div_1 = child(div);
	var div_2 = child(div_1);
	var div_3 = child(div_2);
	var div_4 = child(div_3);
	var button = child(div_4);
	var div_5 = sibling(button, 2);
	var button_1 = child(div_5);
	var text$1 = child(button_1);
	next();
	reset(button_1);
	reset(div_5);
	var button_2 = sibling(div_5, 2);
	var node_1 = sibling(button_2, 2);
	var consequent = ($$anchor) => {
		var div_6 = root_3();
		var div_7 = child(div_6);
		var div_8 = child(div_7);
		var div_9 = child(div_8);
		var div_10 = child(div_9);
		var button_3 = child(div_10);
		reset(div_10);
		var div_11 = sibling(div_10, 2);
		var text_1 = child(div_11, true);
		reset(div_11);
		var div_12 = sibling(div_11, 2);
		var button_4 = child(div_12);
		reset(div_12);
		reset(div_9);
		var div_13 = sibling(div_9, 2);
		each(div_13, 20, () => Array.from({ length: 12 }, (_, i) => i), index, ($$anchor, monthIndex) => {
			const monthDate = /* @__PURE__ */ user_derived(() => new Date(get(pickerYear), monthIndex, 1));
			const mStr = /* @__PURE__ */ user_derived(() => getMonthString(get(monthDate)));
			const isCurrentMonth = /* @__PURE__ */ user_derived(() => get(mStr) === getMonthString(/* @__PURE__ */ new Date()));
			const isSelected = /* @__PURE__ */ user_derived(() => get(mStr) === get(anchorMonthStr));
			const isDisabled = /* @__PURE__ */ user_derived(() => get(allMonths).length > 0 && !get(allMonths).includes(get(mStr)));
			var button_5 = root_4();
			var text_2 = child(button_5, true);
			reset(button_5);
			template_effect(($0, $1) => {
				set_class(button_5, 1, `ghost-button secondary type-body month-picker-months-item
													${get(isSelected) ? "is-selected" : ""} 
													${get(isCurrentMonth) ? "is-current-month" : ""} 
													${get(isDisabled) ? "is-disabled" : ""}`);
				set_attribute(button_5, "aria-label", $0);
				button_5.disabled = get(isDisabled);
				set_text(text_2, $1);
			}, [() => get(monthDate).toLocaleDateString("en-US", {
				month: "short",
				year: "numeric"
			}), () => get(monthDate).toLocaleDateString("en-US", { month: "short" })]);
			delegated("click", button_5, () => !get(isDisabled) && selectMonth(get(mStr)));
			append($$anchor, button_5);
		});
		reset(div_13);
		reset(div_8);
		reset(div_7);
		next(2);
		reset(div_6);
		template_effect(() => {
			button_3.disabled = get(pickerYear) <= get(minPickerYear);
			set_text(text_1, get(pickerYear));
			button_4.disabled = get(pickerYear) >= get(maxPickerYear);
		});
		delegated("click", button_3, prevPickerYear);
		delegated("click", button_4, nextPickerYear);
		append($$anchor, div_6);
	};
	if_block(node_1, ($$render) => {
		if (get(showMonthPicker)) $$render(consequent);
	});
	reset(div_4);
	var div_14 = sibling(div_4, 2);
	var button_6 = child(div_14);
	reset(div_14);
	var div_15 = sibling(div_14, 2);
	var node_2 = child(div_15);
	var consequent_1 = ($$anchor) => {
		var div_16 = root_5();
		var span = child(div_16);
		var text_3 = child(span, true);
		reset(span);
		var div_17 = sibling(span, 2);
		var input_1 = child(div_17);
		remove_input_defaults(input_1);
		reset(div_17);
		var span_1 = sibling(div_17, 2);
		var text_4 = child(span_1, true);
		reset(span_1);
		reset(div_16);
		template_effect(($0, $1) => {
			set_text(text_3, $0);
			set_attribute(input_1, "max", get(scrubberMax));
			set_value(input_1, get(sliderValue) === -1 ? 0 : get(sliderValue));
			set_text(text_4, $1);
		}, [() => formatMonthHeader(get(allMonths)[0]), () => formatMonthHeader(get(allMonths)[get(allMonths).length - 1])]);
		delegated("input", input_1, (e) => {
			const val = parseInt(e.currentTarget.value);
			const targetMonth = get(allMonths)[val];
			set(anchorMonthStr, targetMonth, true);
			if (get(selectedMonth)) set(selectedMonth, targetMonth, true);
			budgetRepository.ensureMonthLoaded(targetMonth);
			scrollToMonth(targetMonth, "auto");
		});
		append($$anchor, div_16);
	};
	if_block(node_2, ($$render) => {
		if (get(scrubberMax) > 0) $$render(consequent_1);
	});
	var node_3 = sibling(node_2, 2);
	var consequent_2 = ($$anchor) => {
		var div_18 = root_6();
		var node_4 = child(div_18);
		Calendar(node_4, { class: "h-3.5 w-3.5 text-indigo-400" });
		var span_2 = sibling(node_4, 2);
		var text_5 = child(span_2, true);
		reset(span_2);
		reset(div_18);
		template_effect(() => {
			set_style(div_18, `left: ${get(hoverTooltipX) ?? ""}px; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15), 0 2px 4px rgba(0, 0, 0, 0.1);`);
			set_text(text_5, get(hoveredMonthVal));
		});
		append($$anchor, div_18);
	};
	if_block(node_3, ($$render) => {
		if (get(isHoveringSlider) && get(hoveredMonthVal)) $$render(consequent_2);
	});
	reset(div_15);
	reset(div_3);
	var div_19 = sibling(div_3, 2);
	var span_3 = child(div_19);
	var button_7 = child(span_3);
	var button_8 = sibling(button_7, 2);
	var button_9 = sibling(button_8, 2);
	reset(span_3);
	var button_10 = sibling(span_3, 2);
	Settings(child(button_10), { class: "h-3.5 w-3.5" });
	next();
	reset(button_10);
	reset(div_19);
	reset(div_2);
	reset(div_1);
	var div_20 = sibling(div_1, 2);
	var div_21 = child(div_20);
	var div_22 = child(div_21);
	var table = child(div_22);
	var colgroup = child(table);
	var col = child(colgroup);
	each(sibling(col), 16, () => get(visibleMonths), (mDate) => mDate, ($$anchor, mDate) => {
		var fragment_1 = root_7();
		var col_1 = first_child(fragment_1);
		var col_2 = sibling(col_1, 2);
		var col_3 = sibling(col_2, 2);
		var col_4 = sibling(col_3, 2);
		template_effect(() => {
			set_style(col_1, `width: ${$animatedMonthWidth() * 135 / 350}px;`);
			set_style(col_2, `width: ${$animatedMonthWidth() * 95 / 350}px;`);
			set_style(col_3, `width: ${$animatedMonthWidth() * 120 / 350}px;`);
			set_style(col_4, `width: ${(get(inspectorMonth) === mDate ? get(activeInspectorWidth) : 0) ?? ""}px;`);
		});
		append($$anchor, fragment_1);
	});
	reset(colgroup);
	var thead = sibling(colgroup);
	var tr = child(thead);
	var th = child(tr);
	var div_23 = child(th);
	var div_24 = sibling(child(div_23), 2);
	var node_7 = child(div_24);
	Search(node_7, { class: "absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-400" });
	var input_2 = sibling(node_7, 2);
	remove_input_defaults(input_2);
	var node_8 = sibling(input_2, 2);
	var consequent_3 = ($$anchor) => {
		var button_11 = root_8();
		X(child(button_11), { class: "h-3.5 w-3.5" });
		reset(button_11);
		delegated("click", button_11, () => set(searchQuery, ""));
		append($$anchor, button_11);
	};
	if_block(node_8, ($$render) => {
		if (get(searchQuery)) $$render(consequent_3);
	});
	reset(div_24);
	reset(div_23);
	reset(th);
	each(sibling(th), 18, () => get(visibleMonths), (mDate) => mDate, ($$anchor, mDate) => {
		const isCurrent = /* @__PURE__ */ user_derived(() => mDate === currentMonthStr);
		const isOdd = /* @__PURE__ */ user_derived(() => parseInt(mDate.split("-")[1]) % 2 === 1);
		const solidBg = /* @__PURE__ */ user_derived(() => get(isCurrent) ? "bg-ynab-bg-current sticky-border-r-b-t-current" : get(isOdd) ? "bg-ynab-bg-odd sticky-border-r-b" : "bg-ynab-bg-even sticky-border-r-b");
		const monthNoteText = /* @__PURE__ */ user_derived(() => get(monthlyMetadataMap).get(mDate)?.note);
		var th_1 = root_9();
		set_attribute(th_1, "colspan", 4);
		var div_25 = child(th_1);
		var div_26 = child(div_25);
		var span_4 = child(div_26);
		var text_6 = child(span_4, true);
		reset(span_4);
		var node_11 = sibling(span_4, 2);
		var consequent_4 = ($$anchor) => {
			append($$anchor, root_10());
		};
		if_block(node_11, ($$render) => {
			if (get(isCurrent)) $$render(consequent_4);
		});
		reset(div_26);
		var node_12 = sibling(div_26, 2);
		var consequent_21 = ($$anchor) => {
			const breakdown = /* @__PURE__ */ user_derived(() => get(rtaBreakdowns)[mDate]);
			var fragment_2 = root_11();
			var div_27 = first_child(fragment_2);
			var div_28 = child(div_27);
			var div_29 = child(div_28);
			var node_13 = child(div_29);
			var consequent_6 = ($$anchor) => {
				var div_30 = root_12();
				var node_14 = child(div_30);
				var consequent_5 = ($$anchor) => {
					append($$anchor, root_13());
				};
				if_block(node_14, ($$render) => {
					if (get(breakdown).hasScheduledDot) $$render(consequent_5);
				});
				var div_31 = sibling(node_14, 2);
				var h1 = child(div_31);
				var div_32 = child(h1);
				var span_7 = child(div_32);
				var bdi = child(span_7);
				var text_7 = child(bdi);
				reset(bdi);
				var text_8 = sibling(bdi, 1, true);
				reset(span_7);
				next(2);
				reset(div_32);
				next(2);
				reset(h1);
				reset(div_31);
				reset(div_30);
				template_effect(($0) => {
					set_class(div_30, 1, `to-be-budgeted ${get(breakdown).total > 0 ? "is-positive" : get(breakdown).total < 0 ? "is-negative" : "is-zero"} relative flex-1 cursor-pointer`);
					set_attribute(div_30, "title", get(breakdown).hasScheduledDot ? "Includes scheduled transactions (planning)" : "");
					set_attribute(h1, "id", `rta-heading-total-${mDate ?? ""}`);
					set_class(span_7, 1, `user-data currency ${get(breakdown).total > 0 ? "positive" : get(breakdown).total < 0 ? "negative" : "zero"} tabular-nums`);
					set_text(text_7, `${get(breakdown).total < 0 ? "-" : ""}$`);
					set_text(text_8, $0);
				}, [() => formatCurrency(Math.abs(get(breakdown).total))]);
				delegated("click", div_30, (e) => toggleRtaPopup(mDate, e));
				delegated("keydown", div_30, (e) => {
					if (e.key === "Enter" || e.key === " ") {
						e.preventDefault();
						toggleRtaPopup(mDate, e);
					}
				});
				append($$anchor, div_30);
			};
			if_block(node_13, ($$render) => {
				if (settingsService.rtaDisplay === "both" || settingsService.rtaDisplay === "rta-only") $$render(consequent_6);
			});
			var node_15 = sibling(node_13, 2);
			var consequent_8 = ($$anchor) => {
				var div_33 = root_14();
				var node_16 = child(div_33);
				var consequent_7 = ($$anchor) => {
					append($$anchor, root_15());
				};
				if_block(node_16, ($$render) => {
					if (get(breakdown).hasScheduledDot) $$render(consequent_7);
				});
				var div_34 = sibling(node_16, 2);
				var h1_1 = child(div_34);
				var div_35 = child(h1_1);
				var span_9 = child(div_35);
				var bdi_1 = child(span_9);
				var text_9 = child(bdi_1);
				reset(bdi_1);
				var text_10 = sibling(bdi_1, 1, true);
				reset(span_9);
				next(2);
				reset(div_35);
				next(2);
				reset(h1_1);
				reset(div_34);
				reset(div_33);
				template_effect(($0) => {
					set_class(div_33, 1, `to-be-budgeted ${get(breakdown).rolloverRta > 0 ? "is-positive" : get(breakdown).rolloverRta < 0 ? "is-negative" : "is-zero"} relative flex-1 cursor-pointer`);
					set_attribute(div_33, "title", get(breakdown).hasScheduledDot ? "Includes scheduled transactions (planning)" : "");
					set_attribute(h1_1, "id", `rta-heading-rollover-${mDate ?? ""}`);
					set_class(span_9, 1, `user-data currency ${get(breakdown).rolloverRta > 0 ? "positive" : get(breakdown).rolloverRta < 0 ? "negative" : "zero"} tabular-nums`);
					set_text(text_9, `${get(breakdown).rolloverRta < 0 ? "-" : ""}$`);
					set_text(text_10, $0);
				}, [() => formatCurrency(Math.abs(get(breakdown).rolloverRta))]);
				delegated("click", div_33, (e) => toggleRtaPopup(mDate, e));
				delegated("keydown", div_33, (e) => {
					if (e.key === "Enter" || e.key === " ") {
						e.preventDefault();
						toggleRtaPopup(mDate, e);
					}
				});
				append($$anchor, div_33);
			};
			if_block(node_15, ($$render) => {
				if (settingsService.rtaDisplay === "both" || settingsService.rtaDisplay === "rollover-only") $$render(consequent_8);
			});
			reset(div_29);
			var node_17 = sibling(div_29, 2);
			var consequent_17 = ($$anchor) => {
				var div_36 = root_16();
				var div_37 = child(div_36);
				var div_38 = child(div_37);
				var div_39 = child(div_38);
				var div_40 = child(div_39);
				var div_41 = child(div_40);
				var button_12 = sibling(child(div_41), 2);
				X(child(button_12), { class: "h-3.5 w-3.5" });
				reset(button_12);
				reset(div_41);
				var div_42 = sibling(div_41, 2);
				var div_43 = child(div_42);
				var span_10 = child(div_43);
				var text_11 = child(span_10);
				var node_19 = sibling(text_11);
				var consequent_9 = ($$anchor) => {
					append($$anchor, root_17());
				};
				var d_1 = /* @__PURE__ */ user_derived(() => get(breakdown).hasScheduledDot && Math.abs(get(breakdown).leftover - get(breakdown).nativeLeftover) > .001);
				if_block(node_19, ($$render) => {
					if (get(d_1)) $$render(consequent_9);
				});
				reset(span_10);
				var span_12 = sibling(span_10, 2);
				var text_12 = child(span_12);
				reset(span_12);
				reset(div_43);
				var node_20 = sibling(div_43, 2);
				var consequent_10 = ($$anchor) => {
					var div_44 = root_18();
					var span_13 = child(div_44);
					var text_13 = child(span_13);
					reset(span_13);
					var span_14 = sibling(span_13, 2);
					var text_14 = child(span_14);
					reset(span_14);
					reset(div_44);
					template_effect(($0) => {
						set_text(text_13, `Overspending in ${get(breakdown).prevMonthStr ?? ""}`);
						set_text(text_14, `-$${$0 ?? ""}`);
					}, [() => formatCurrency(get(breakdown).overspendingPrev)]);
					append($$anchor, div_44);
				};
				if_block(node_20, ($$render) => {
					if (get(breakdown).overspendingPrev > 0) $$render(consequent_10);
				});
				var div_45 = sibling(node_20, 2);
				var span_15 = sibling(child(div_45), 2);
				var text_15 = child(span_15);
				reset(span_15);
				reset(div_45);
				var node_21 = sibling(div_45, 2);
				var consequent_11 = ($$anchor) => {
					var div_46 = root_19();
					var span_16 = sibling(child(div_46), 2);
					var text_16 = child(span_16, true);
					reset(span_16);
					reset(div_46);
					template_effect(($0) => set_text(text_16, $0), [() => get(breakdown).rolloverRta < 0 ? `-$${formatCurrency(Math.abs(get(breakdown).rolloverRta))}` : `$${formatCurrency(get(breakdown).rolloverRta)}`]);
					append($$anchor, div_46);
				};
				if_block(node_21, ($$render) => {
					if (settingsService.rtaDisplay === "both" || settingsService.rtaDisplay === "rollover-only") $$render(consequent_11);
				});
				var div_47 = sibling(node_21, 2);
				var span_17 = child(div_47);
				var node_22 = sibling(child(span_17));
				var consequent_12 = ($$anchor) => {
					append($$anchor, root_20());
				};
				if_block(node_22, ($$render) => {
					if (get(breakdown).hasScheduledDot && get(breakdown).scheduledInflow > 0) $$render(consequent_12);
				});
				reset(span_17);
				var node_23 = sibling(span_17, 2);
				var consequent_13 = ($$anchor) => {
					var button_13 = root_21();
					var text_17 = child(button_13);
					reset(button_13);
					template_effect(($0) => set_text(text_17, `+$${$0 ?? ""}`), [() => formatCurrency(get(breakdown).inflow)]);
					delegated("click", button_13, (e) => {
						e.stopPropagation();
						loadRtaInflowTransactions(mDate);
					});
					append($$anchor, button_13);
				};
				var alternate = ($$anchor) => {
					var span_19 = root_22();
					var text_18 = child(span_19);
					reset(span_19);
					template_effect(($0) => set_text(text_18, `+$${$0 ?? ""}`), [() => formatCurrency(get(breakdown).inflow)]);
					append($$anchor, span_19);
				};
				if_block(node_23, ($$render) => {
					if (get(breakdown).inflow > 0) $$render(consequent_13);
					else $$render(alternate, -1);
				});
				reset(div_47);
				var div_48 = sibling(div_47, 2);
				var span_20 = sibling(child(div_48), 2);
				var text_19 = child(span_20);
				reset(span_20);
				reset(div_48);
				reset(div_42);
				var node_24 = sibling(div_42, 2);
				var consequent_14 = ($$anchor) => {
					var div_49 = root_23();
					var span_21 = sibling(child(div_49), 2);
					var text_20 = child(span_21, true);
					reset(span_21);
					reset(div_49);
					template_effect(($0) => {
						set_class(span_21, 1, `font-mono text-[14.5px] font-black ${get(breakdown).total > 0 ? "text-emerald-400" : get(breakdown).total === 0 ? "text-slate-400" : "text-rose-400"}`);
						set_text(text_20, $0);
					}, [() => get(breakdown).total < 0 ? `-$${formatCurrency(Math.abs(get(breakdown).total))}` : `$${formatCurrency(get(breakdown).total)}`]);
					append($$anchor, div_49);
				};
				if_block(node_24, ($$render) => {
					if (settingsService.rtaDisplay === "both" || settingsService.rtaDisplay === "rta-only") $$render(consequent_14);
				});
				reset(div_40);
				reset(div_39);
				var div_50 = sibling(div_39, 2);
				var div_51 = child(div_50);
				var div_52 = child(div_51);
				var button_14 = child(div_52);
				Arrow_left(child(button_14), { class: "h-3.5 w-3.5" });
				next();
				reset(button_14);
				var button_15 = sibling(button_14, 2);
				X(child(button_15), { class: "h-3.5 w-3.5" });
				reset(button_15);
				reset(div_52);
				var div_53 = sibling(div_52, 2);
				var node_27 = child(div_53);
				var consequent_15 = ($$anchor) => {
					var div_54 = root_24();
					Refresh_cw(child(div_54), { class: "mb-2 h-5 w-5 animate-spin text-[color:var(--labelSecondary)]" });
					next(2);
					reset(div_54);
					append($$anchor, div_54);
				};
				var consequent_16 = ($$anchor) => {
					append($$anchor, root_25());
				};
				var alternate_1 = ($$anchor) => {
					var div_56 = root_26();
					var table_1 = child(div_56);
					var tbody = sibling(child(table_1), 2);
					each(tbody, 21, () => get(rtaPopupTransactions), index, ($$anchor, tx) => {
						var tr_1 = root_27();
						var td = child(tr_1);
						var text_21 = child(td, true);
						reset(td);
						var td_1 = sibling(td);
						var text_22 = child(td_1, true);
						reset(td_1);
						var td_2 = sibling(td_1);
						var text_23 = child(td_2, true);
						reset(td_2);
						var td_3 = sibling(td_2);
						var text_24 = child(td_3, true);
						reset(td_3);
						var td_4 = sibling(td_3);
						var text_25 = child(td_4, true);
						var text_26 = sibling(text_25, 2, true);
						reset(td_4);
						reset(tr_1);
						template_effect(($0, $1, $2, $3, $4) => {
							set_class(tr_1, 1, `budget-activity ynab-table-row ${get(tx).id ? "cursor-pointer" : ""} ${get(tx).isScheduled ? "italic opacity-60" : ""}`);
							set_attribute(tr_1, "title", get(tx).id ? "Click to view in YNAB register" : "");
							set_attribute(td, "title", get(tx).accountName);
							set_text(text_21, get(tx).accountName);
							set_text(text_22, $0);
							set_attribute(td_2, "title", $1);
							set_text(text_23, $2);
							set_attribute(td_3, "title", get(tx).memo);
							set_text(text_24, get(tx).memo);
							set_class(td_4, 1, `ynab-table-col user-data amount-column ${get(tx).amount < 0 ? "negative" : get(tx).amount > 0 ? "positive" : ""}`);
							set_attribute(td_4, "title", `${get(tx).amount < 0 ? "-" : ""}$${$3 ?? ""}`);
							set_text(text_25, get(tx).amount < 0 ? "-" : "");
							set_text(text_26, $4);
						}, [
							() => formatDateDisplay(get(tx).date),
							() => cleanPayeeName(get(tx).payee),
							() => cleanPayeeName(get(tx).payee),
							() => formatCurrency(Math.abs(get(tx).amount)),
							() => formatCurrency(Math.abs(get(tx).amount))
						]);
						delegated("click", tr_1, () => handleRtaTransactionClick(get(tx)));
						append($$anchor, tr_1);
					});
					reset(tbody);
					reset(table_1);
					reset(div_56);
					append($$anchor, div_56);
				};
				if_block(node_27, ($$render) => {
					if (get(rtaPopupLoading)) $$render(consequent_15);
					else if (get(rtaPopupTransactions).length === 0) $$render(consequent_16, 1);
					else $$render(alternate_1, -1);
				});
				reset(div_53);
				reset(div_51);
				reset(div_50);
				reset(div_38);
				reset(div_37);
				next(2);
				reset(div_36);
				template_effect(($0, $1, $2) => {
					set_attribute(div_36, "id", `rta-popup-${mDate ?? ""}`);
					set_class(div_36, 1, `ynab-multimonth-note-popover absolute ${get(rtaPopupShowTransactions) ? "showing-transactions" : ""}`);
					set_style(div_38, `width: 200%; transform: translateX(${get(rtaPopupShowTransactions) ? "-50%" : "0"}); display: flex; transition: transform 0.25s ease-in-out;`);
					set_text(text_11, `Left over from ${get(breakdown).prevMonthStr ?? ""} `);
					set_text(text_12, `${get(breakdown).leftover < 0 ? "-" : ""}$${$0 ?? ""}`);
					set_text(text_15, `-$${$1 ?? ""}`);
					set_text(text_19, `-$${$2 ?? ""}`);
				}, [
					() => formatCurrency(Math.abs(get(breakdown).leftover)),
					() => formatCurrency(get(breakdown).assignedThis),
					() => formatCurrency(get(breakdown).assignedFuture)
				]);
				event("wheel", div_36, handleModalTableWheel);
				delegated("click", button_12, (e) => {
					e.stopPropagation();
					set(activeRtaPopupMonth, null);
				});
				delegated("click", button_14, (e) => {
					e.stopPropagation();
					set(rtaPopupShowTransactions, false);
				});
				delegated("click", button_15, (e) => {
					e.stopPropagation();
					set(activeRtaPopupMonth, null);
				});
				transition(3, div_36, () => fade, () => ({ duration: 100 }));
				append($$anchor, div_36);
			};
			if_block(node_17, ($$render) => {
				if (get(activeRtaPopupMonth) === mDate) $$render(consequent_17);
			});
			reset(div_28);
			reset(div_27);
			var div_57 = sibling(div_27, 2);
			var div_58 = child(div_57);
			var button_16 = child(div_58);
			Zap(child(button_16), { size: 18 });
			reset(button_16);
			var node_30 = sibling(button_16, 2);
			var consequent_18 = ($$anchor) => {
				var div_59 = root_28();
				var div_60 = child(div_59);
				var div_61 = child(div_60);
				var div_62 = child(div_61);
				var button_17 = sibling(child(div_62), 2);
				reset(div_62);
				var div_63 = sibling(div_62, 2);
				var div_64 = child(div_63);
				var div_65 = child(div_64);
				var button_18 = child(div_65);
				var div_66 = sibling(child(button_18), 2);
				var strong = child(div_66);
				var span_22 = child(strong);
				var text_27 = sibling(child(span_22), 1, true);
				reset(span_22);
				reset(strong);
				reset(div_66);
				reset(button_18);
				reset(div_65);
				var div_67 = sibling(div_65, 2);
				var button_19 = child(div_67);
				var div_68 = sibling(child(button_19), 2);
				var strong_1 = child(div_68);
				var span_23 = child(strong_1);
				var text_28 = sibling(child(span_23), 1, true);
				reset(span_23);
				reset(strong_1);
				reset(div_68);
				reset(button_19);
				var button_20 = sibling(button_19, 2);
				var div_69 = sibling(child(button_20), 2);
				var strong_2 = child(div_69);
				var span_24 = child(strong_2);
				var text_29 = sibling(child(span_24), 1, true);
				reset(span_24);
				reset(strong_2);
				reset(div_69);
				reset(button_20);
				var button_21 = sibling(button_20, 2);
				var div_70 = sibling(child(button_21), 2);
				var strong_3 = child(div_70);
				var span_25 = child(strong_3);
				var text_30 = sibling(child(span_25), 1, true);
				reset(span_25);
				reset(strong_3);
				reset(div_70);
				reset(button_21);
				var button_22 = sibling(button_21, 2);
				var div_71 = sibling(child(button_22), 2);
				var strong_4 = child(div_71);
				var span_26 = child(strong_4);
				var text_31 = sibling(child(span_26), 1, true);
				reset(span_26);
				reset(strong_4);
				reset(div_71);
				reset(button_22);
				reset(div_67);
				var div_72 = sibling(div_67, 2);
				var button_23 = child(div_72);
				var div_73 = sibling(child(button_23), 2);
				var strong_5 = child(div_73);
				var span_27 = child(strong_5);
				var bdi_2 = child(span_27);
				var text_32 = child(bdi_2);
				reset(bdi_2);
				var text_33 = sibling(bdi_2, 1, true);
				reset(span_27);
				reset(strong_5);
				reset(div_73);
				reset(button_23);
				var button_24 = sibling(button_23, 2);
				var div_74 = sibling(child(button_24), 2);
				var strong_6 = child(div_74);
				var span_28 = child(strong_6);
				var text_34 = sibling(child(span_28), 1, true);
				reset(span_28);
				reset(strong_6);
				reset(div_74);
				reset(button_24);
				reset(div_72);
				reset(div_64);
				reset(div_63);
				reset(div_61);
				reset(div_60);
				next(2);
				reset(div_59);
				template_effect(($0, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) => {
					set_attribute(div_59, "id", `assign-modal-${mDate ?? ""}`);
					set_attribute(strong, "title", `$${$0 ?? ""}`);
					set_class(span_22, 1, `user-data currency tabular-nums ${get(headerAutoAssignTotals).underfunded > 0 ? "positive" : "zero"}`);
					set_text(text_27, $1);
					set_attribute(strong_1, "title", `$${$2 ?? ""}`);
					set_class(span_23, 1, `user-data currency tabular-nums ${get(headerAutoAssignTotals).assigned_last > 0 ? "positive" : "zero"}`);
					set_text(text_28, $3);
					set_attribute(strong_2, "title", `$${$4 ?? ""}`);
					set_class(span_24, 1, `user-data currency tabular-nums ${get(headerAutoAssignTotals).spent_last > 0 ? "positive" : "zero"}`);
					set_text(text_29, $5);
					set_attribute(strong_3, "title", `$${$6 ?? ""}`);
					set_class(span_25, 1, `user-data currency tabular-nums ${get(headerAutoAssignTotals).avg_assigned > 0 ? "positive" : "zero"}`);
					set_text(text_30, $7);
					set_attribute(strong_4, "title", `$${$8 ?? ""}`);
					set_class(span_26, 1, `user-data currency tabular-nums ${get(headerAutoAssignTotals).avg_spent > 0 ? "positive" : "zero"}`);
					set_text(text_31, $9);
					set_attribute(strong_5, "title", `$${$10 ?? ""}`);
					set_class(span_27, 1, `user-data currency tabular-nums ${get(headerAutoAssignTotals).reset_available !== 0 ? "negative" : "zero"}`);
					set_text(text_32, `${get(headerAutoAssignTotals).reset_available < 0 ? "-" : ""}$`);
					set_text(text_33, $11);
					set_attribute(strong_6, "title", `$${$12 ?? ""}`);
					set_class(span_28, 1, `user-data currency tabular-nums ${get(headerAutoAssignTotals).reset_assigned !== 0 ? "negative" : "zero"}`);
					set_text(text_34, $13);
				}, [
					() => formatCurrency(get(headerAutoAssignTotals).underfunded),
					() => formatCurrency(get(headerAutoAssignTotals).underfunded),
					() => formatCurrency(get(headerAutoAssignTotals).assigned_last),
					() => formatCurrency(get(headerAutoAssignTotals).assigned_last),
					() => formatCurrency(get(headerAutoAssignTotals).spent_last),
					() => formatCurrency(get(headerAutoAssignTotals).spent_last),
					() => formatCurrency(get(headerAutoAssignTotals).avg_assigned),
					() => formatCurrency(get(headerAutoAssignTotals).avg_assigned),
					() => formatCurrency(get(headerAutoAssignTotals).avg_spent),
					() => formatCurrency(get(headerAutoAssignTotals).avg_spent),
					() => formatCurrency(Math.abs(get(headerAutoAssignTotals).reset_available)),
					() => formatCurrency(Math.abs(get(headerAutoAssignTotals).reset_available)),
					() => formatCurrency(get(headerAutoAssignTotals).reset_assigned),
					() => formatCurrency(get(headerAutoAssignTotals).reset_assigned)
				]);
				event("wheel", div_59, (e) => {
					e.stopPropagation();
					e.preventDefault();
				});
				delegated("click", button_17, () => {
					set(activeAssignModalMonth, null);
				});
				delegated("click", button_18, () => runMonthAutoAssign(mDate, "underfunded"));
				delegated("click", button_19, () => runMonthAutoAssign(mDate, "assigned_last"));
				delegated("click", button_20, () => runMonthAutoAssign(mDate, "spent_last"));
				delegated("click", button_21, () => runMonthAutoAssign(mDate, "avg_assigned"));
				delegated("click", button_22, () => runMonthAutoAssign(mDate, "avg_spent"));
				delegated("click", button_23, () => runMonthAutoAssign(mDate, "reset_available"));
				delegated("click", button_24, () => runMonthAutoAssign(mDate, "reset_assigned"));
				transition(3, div_59, () => fade, () => ({ duration: 100 }));
				append($$anchor, div_59);
			};
			if_block(node_30, ($$render) => {
				if (get(activeAssignModalMonth) === mDate) $$render(consequent_18);
			});
			reset(div_58);
			var div_75 = sibling(div_58, 2);
			var button_25 = child(div_75);
			File_text(child(button_25), { size: 18 });
			reset(button_25);
			var node_32 = sibling(button_25, 2);
			var consequent_19 = ($$anchor) => {
				append($$anchor, root_29());
			};
			if_block(node_32, ($$render) => {
				if (get(monthNoteText)) $$render(consequent_19);
			});
			var node_33 = sibling(node_32, 2);
			var consequent_20 = ($$anchor) => {
				var div_76 = root_30();
				var div_77 = child(div_76);
				var textarea_1 = child(div_77);
				remove_textarea_child(textarea_1);
				reset(div_77);
				var div_78 = sibling(div_77, 2);
				var button_26 = child(div_78);
				reset(div_78);
				next(2);
				reset(div_76);
				template_effect(() => set_attribute(div_76, "id", `month-note-popup-${mDate ?? ""}`));
				event("wheel", div_76, handleNotePopupWheel);
				delegated("keydown", textarea_1, (e) => {
					if (e.key === "Enter" && !e.shiftKey) {
						e.preventDefault();
						saveMonthNote(mDate);
					}
				});
				bind_value(textarea_1, () => get(editingNoteText), ($$value) => set(editingNoteText, $$value));
				delegated("click", button_26, () => saveMonthNote(mDate));
				transition(3, div_76, () => fade, () => ({ duration: 100 }));
				append($$anchor, div_76);
			};
			if_block(node_33, ($$render) => {
				if (get(activeNoteModalMonth) === mDate) $$render(consequent_20);
			});
			reset(div_75);
			reset(div_57);
			template_effect(($0) => {
				set_class(button_16, 1, `header-icon-button ${get(activeAssignModalMonth) === mDate ? "active" : ""}`);
				set_class(button_25, 1, `header-icon-button ${get(monthNoteText) || get(activeNoteModalMonth) === mDate ? "active" : ""}`);
				set_attribute(button_25, "title", $0);
			}, [() => get(monthNoteText) ? get(monthNoteText).length > 120 ? get(monthNoteText).slice(0, 120) + "..." : get(monthNoteText) : "Month Note"]);
			delegated("click", button_16, (e) => {
				e.stopPropagation();
				set(activeRtaPopupMonth, null);
				set(activeNoteModalMonth, null);
				set(activeAssignModalMonth, get(activeAssignModalMonth) === mDate ? null : mDate, true);
			});
			delegated("click", button_25, (e) => {
				e.stopPropagation();
				set(activeRtaPopupMonth, null);
				set(activeAssignModalMonth, null);
				if (get(activeNoteModalMonth) === mDate) set(activeNoteModalMonth, null);
				else {
					set(activeNoteModalMonth, mDate, true);
					set(editingNoteText, get(monthNoteText) || "", true);
				}
			});
			append($$anchor, fragment_2);
		};
		if_block(node_12, ($$render) => {
			if (get(rtaBreakdowns)[mDate]) $$render(consequent_21);
		});
		reset(div_25);
		reset(th_1);
		template_effect(($0) => {
			set_attribute(th_1, "id", `month-header-${mDate ?? ""}`);
			set_class(th_1, 1, `sticky top-0 ${get(activeRtaPopupMonth) === mDate || get(activeAssignModalMonth) === mDate || get(activeNoteModalMonth) === mDate ? "z-[60]" : "z-20"} px-4 py-3 text-center select-none ${get(solidBg) ?? ""}`);
			set_class(span_4, 1, `text-[18px] tracking-wide ${get(isCurrent) ? "text-indigo-400" : "text-slate-100"}`);
			set_text(text_6, $0);
		}, [() => formatMonthHeader(mDate)]);
		append($$anchor, th_1);
	});
	reset(tr);
	var tr_2 = sibling(tr);
	each(tr_2, 22, () => get(visibleMonths), (mDate) => mDate, ($$anchor, mDate) => {
		const isCurrent = /* @__PURE__ */ user_derived(() => mDate === currentMonthStr);
		const isOdd = /* @__PURE__ */ user_derived(() => parseInt(mDate.split("-")[1]) % 2 === 1);
		const solidBg = /* @__PURE__ */ user_derived(() => get(isCurrent) ? "bg-ynab-bg-current-header" : get(isOdd) ? "bg-ynab-bg-odd-header" : "bg-ynab-bg-even-header");
		const isInspectorVisible = /* @__PURE__ */ user_derived(() => get(inspectorMonth) === mDate);
		var fragment_3 = root_31();
		var th_2 = first_child(fragment_3);
		var div_79 = child(th_2);
		var div_80 = child(div_79);
		var button_27 = child(div_80);
		var svg = child(button_27);
		reset(button_27);
		reset(div_80);
		next(2);
		reset(div_79);
		var node_34 = sibling(div_79, 2);
		var consequent_22 = ($$anchor) => {
			var div_81 = root_32();
			var span_30 = child(div_81);
			var text_35 = child(span_30, true);
			var text_36 = sibling(text_35, 2, true);
			reset(span_30);
			reset(div_81);
			template_effect(($0) => {
				set_text(text_35, get(monthStats)[mDate].budgeted < 0 ? "-" : "");
				set_text(text_36, $0);
			}, [() => formatCurrency(Math.abs(get(monthStats)[mDate].budgeted))]);
			append($$anchor, div_81);
		};
		if_block(node_34, ($$render) => {
			if (get(monthStats)[mDate]) $$render(consequent_22);
		});
		reset(th_2);
		var th_3 = sibling(th_2, 2);
		var node_35 = child(th_3);
		var consequent_23 = ($$anchor) => {
			append($$anchor, root_33());
		};
		if_block(node_35, ($$render) => {
			if (get(monthStats)[mDate]?.hasScheduledActivity) $$render(consequent_23);
		});
		var node_36 = sibling(node_35, 4);
		var consequent_24 = ($$anchor) => {
			var div_82 = root_34();
			var span_32 = child(div_82);
			var bdi_3 = child(span_32);
			var text_37 = child(bdi_3);
			reset(bdi_3);
			var text_38 = sibling(bdi_3, 1, true);
			reset(span_32);
			reset(div_82);
			template_effect(($0) => {
				set_class(span_32, 1, `currency tabular-nums ${get(monthStats)[mDate].activity < 0 ? "zero" : ""} text-sm font-bold text-[color:var(--labelHeading)]`);
				set_text(text_37, `${get(monthStats)[mDate].activity < 0 ? "-" : ""}$`);
				set_text(text_38, $0);
			}, [() => formatCurrency(Math.abs(get(monthStats)[mDate].activity))]);
			append($$anchor, div_82);
		};
		if_block(node_36, ($$render) => {
			if (get(monthStats)[mDate]) $$render(consequent_24);
		});
		reset(th_3);
		var th_4 = sibling(th_3, 2);
		var node_37 = child(th_4);
		var consequent_25 = ($$anchor) => {
			append($$anchor, root_35());
		};
		if_block(node_37, ($$render) => {
			if (get(monthStats)[mDate]?.hasScheduledAvailable) $$render(consequent_25);
		});
		var node_38 = sibling(node_37, 4);
		var consequent_26 = ($$anchor) => {
			const val = /* @__PURE__ */ user_derived(() => get(monthStats)[mDate].available);
			var div_83 = root_36();
			var div_84 = child(div_83);
			var text_39 = child(div_84);
			reset(div_84);
			reset(div_83);
			template_effect(($0) => {
				set_class(div_84, 1, `ynab-new-budget-available-number user-data max-w-fit tabular-nums transition duration-150 select-none ${get(val) > 0 ? "positive" : get(val) < 0 ? "negative" : "zero"} font-bold`);
				set_text(text_39, `${get(val) < 0 ? "-" : ""}$${$0 ?? ""}`);
			}, [() => formatCurrency(Math.abs(get(val)))]);
			append($$anchor, div_83);
		};
		if_block(node_38, ($$render) => {
			if (get(monthStats)[mDate]) $$render(consequent_26);
		});
		reset(th_4);
		var th_5 = sibling(th_4, 2);
		var aside = child(th_5);
		var node_39 = child(aside);
		var consequent_39 = ($$anchor) => {
			const groupCats = /* @__PURE__ */ user_derived(() => get(categories).filter((c) => c.group_id === get(inspectorGroupId) && !c.hidden && !c.deleted));
			const groupSettings = /* @__PURE__ */ user_derived(() => getGroupCompanionSettings(get(groupCats)));
			const currentGroup = /* @__PURE__ */ user_derived(() => get(groups).find((g) => g.group_id === get(inspectorGroupId)));
			var fragment_4 = root_37();
			var div_85 = first_child(fragment_4);
			var div_86 = child(div_85);
			var button_28 = sibling(child(div_86), 2);
			X(child(button_28), { class: "h-3.5 w-3.5" });
			reset(button_28);
			reset(div_86);
			var div_87 = sibling(div_86, 2);
			var div_88 = child(div_87);
			var div_89 = child(div_88);
			var h4 = child(div_89);
			var text_40 = child(h4, true);
			reset(h4);
			reset(div_89);
			var node_41 = sibling(div_89, 2);
			var consequent_27 = ($$anchor) => {
				var button_29 = root_38();
				template_effect(() => set_attribute(button_29, "aria-label", `Edit category group: ${get(currentGroup).name ?? ""}`));
				delegated("click", button_29, (e) => {
					e.stopPropagation();
					openEditCategoryModal(get(currentGroup).group_id, get(currentGroup).name, e.currentTarget, true, !!get(currentGroup).hidden);
				});
				append($$anchor, button_29);
			};
			if_block(node_41, ($$render) => {
				if (get(currentGroup) && get(currentGroup).group_id !== "hidden_group_virtual") $$render(consequent_27);
			});
			reset(div_88);
			reset(div_87);
			reset(div_85);
			var div_90 = sibling(div_85, 2);
			var button_30 = child(div_90);
			var div_91 = child(button_30);
			Target(child(div_91), { class: "h-3.5 w-3.5 text-[var(--labelSecondary,#a0a0a0)]" });
			next(2);
			reset(div_91);
			var node_43 = sibling(div_91, 2);
			var consequent_28 = ($$anchor) => {
				Chevron_down($$anchor, { class: "h-3.5 w-3.5 text-slate-500" });
			};
			var alternate_2 = ($$anchor) => {
				Chevron_right($$anchor, { class: "h-3.5 w-3.5 text-slate-500" });
			};
			if_block(node_43, ($$render) => {
				if (get(isTargetSectionOpen)) $$render(consequent_28);
				else $$render(alternate_2, -1);
			});
			reset(button_30);
			var node_44 = sibling(button_30, 2);
			var consequent_33 = ($$anchor) => {
				var div_92 = root_41();
				var node_45 = child(div_92);
				var consequent_29 = ($$anchor) => {
					var div_93 = root_42();
					var button_31 = sibling(child(div_93), 2);
					reset(div_93);
					delegated("click", button_31, () => set(editingGroupTarget, true));
					append($$anchor, div_93);
				};
				var consequent_32 = ($$anchor) => {
					var div_94 = root_43();
					var div_95 = child(div_94);
					var select_1 = sibling(child(div_95), 2);
					var option_1 = child(select_1);
					option_1.value = option_1.__value = "none";
					var option_2 = sibling(option_1);
					option_2.value = option_2.__value = "NEED";
					var option_3 = sibling(option_2);
					option_3.value = option_3.__value = "TB";
					var option_4 = sibling(option_3);
					option_4.value = option_4.__value = "TBD";
					var option_5 = sibling(option_4);
					option_5.value = option_5.__value = "MF";
					reset(select_1);
					reset(div_95);
					var node_46 = sibling(div_95, 2);
					var consequent_30 = ($$anchor) => {
						var div_96 = root_44();
						var input_3 = sibling(child(div_96), 2);
						remove_input_defaults(input_3);
						reset(div_96);
						template_effect(() => input_3.disabled = get(isSavingTarget));
						delegated("keydown", input_3, async (e) => {
							if (e.key === "Enter") {
								if (get(isSavingTarget)) return;
								set(isSavingTarget, true);
								await saveGroupSettings(get(inspectorGroupId), {
									targetType: get(groupTargetTypeInput) === "none" ? null : get(groupTargetTypeInput),
									targetAmount: get(groupTargetTypeInput) === "none" ? null : parseFloat(get(groupTargetAmountInput)) || 0
								});
								await new Promise((resolve) => setTimeout(resolve, 150));
								set(editingGroupTarget, false);
								set(isSavingTarget, false);
							}
						});
						bind_value(input_3, () => get(groupTargetAmountInput), ($$value) => set(groupTargetAmountInput, $$value));
						append($$anchor, div_96);
					};
					if_block(node_46, ($$render) => {
						if (get(groupTargetTypeInput) !== "none") $$render(consequent_30);
					});
					var div_97 = sibling(node_46, 2);
					var button_32 = child(div_97);
					var node_47 = child(button_32);
					var consequent_31 = ($$anchor) => {
						append($$anchor, root_45());
					};
					if_block(node_47, ($$render) => {
						if (get(isSavingTarget)) $$render(consequent_31);
					});
					next(2);
					reset(button_32);
					var button_33 = sibling(button_32, 2);
					reset(div_97);
					reset(div_94);
					template_effect(() => {
						select_1.disabled = get(isSavingTarget);
						button_32.disabled = get(isSavingTarget);
						button_33.disabled = get(isSavingTarget);
					});
					bind_select_value(select_1, () => get(groupTargetTypeInput), ($$value) => set(groupTargetTypeInput, $$value));
					delegated("click", button_32, async () => {
						set(isSavingTarget, true);
						await saveGroupSettings(get(inspectorGroupId), {
							targetType: get(groupTargetTypeInput) === "none" ? null : get(groupTargetTypeInput),
							targetAmount: get(groupTargetTypeInput) === "none" ? null : parseFloat(get(groupTargetAmountInput)) || 0
						});
						await new Promise((resolve) => setTimeout(resolve, 150));
						set(editingGroupTarget, false);
						set(isSavingTarget, false);
					});
					delegated("click", button_33, () => set(editingGroupTarget, false));
					append($$anchor, div_94);
				};
				var alternate_3 = ($$anchor) => {
					var div_99 = root_46();
					var div_100 = child(div_99);
					var span_34 = child(div_100);
					var text_41 = child(span_34, true);
					reset(span_34);
					var span_35 = sibling(span_34, 2);
					var text_42 = child(span_35);
					reset(span_35);
					reset(div_100);
					var button_34 = sibling(div_100, 2);
					reset(div_99);
					template_effect(($0) => {
						set_text(text_41, get(groupSettings).groupTargetType);
						set_text(text_42, `$${$0 ?? ""}`);
					}, [() => formatCurrency(get(groupSettings).groupTargetAmount || 0)]);
					delegated("click", button_34, () => {
						set(groupTargetTypeInput, get(groupSettings).groupTargetType || "none", true);
						set(groupTargetAmountInput, get(groupSettings).groupTargetAmount ? get(groupSettings).groupTargetAmount.toString() : "", true);
						set(editingGroupTarget, true);
					});
					append($$anchor, div_99);
				};
				if_block(node_45, ($$render) => {
					if (!get(groupSettings).groupTargetType && !get(editingGroupTarget)) $$render(consequent_29);
					else if (get(editingGroupTarget)) $$render(consequent_32, 1);
					else $$render(alternate_3, -1);
				});
				reset(div_92);
				transition(3, div_92, () => slide, () => ({ duration: 150 }));
				append($$anchor, div_92);
			};
			if_block(node_44, ($$render) => {
				if (get(isTargetSectionOpen)) $$render(consequent_33);
			});
			reset(div_90);
			var div_101 = sibling(div_90, 2);
			var button_35 = child(div_101);
			var div_102 = child(button_35);
			var node_48 = child(div_102);
			var consequent_34 = ($$anchor) => {
				var fragment_7 = root_47();
				Refresh_cw(first_child(fragment_7), { class: "h-3.5 w-3.5 animate-spin text-indigo-400" });
				next(2);
				append($$anchor, fragment_7);
			};
			var alternate_4 = ($$anchor) => {
				var fragment_8 = root_48();
				Sparkles(first_child(fragment_8), { class: "h-3.5 w-3.5 animate-pulse text-indigo-400" });
				next(2);
				append($$anchor, fragment_8);
			};
			if_block(node_48, ($$render) => {
				if (get(isAssigningInProgress)) $$render(consequent_34);
				else $$render(alternate_4, -1);
			});
			reset(div_102);
			var node_51 = sibling(div_102, 2);
			var consequent_35 = ($$anchor) => {
				Chevron_down($$anchor, { class: "h-3.5 w-3.5 text-slate-500" });
			};
			var alternate_5 = ($$anchor) => {
				Chevron_right($$anchor, { class: "h-3.5 w-3.5 text-slate-500" });
			};
			if_block(node_51, ($$render) => {
				if (get(isAutoAssignSectionOpen)) $$render(consequent_35);
				else $$render(alternate_5, -1);
			});
			reset(button_35);
			var node_52 = sibling(button_35, 2);
			var consequent_38 = ($$anchor) => {
				var div_103 = root_51();
				var node_53 = child(div_103);
				var consequent_36 = ($$anchor) => {
					var div_104 = root_52();
					var button_36 = child(div_104);
					var span_36 = sibling(child(button_36), 2);
					var text_43 = child(span_36);
					reset(span_36);
					reset(button_36);
					reset(div_104);
					template_effect(($0) => {
						button_36.disabled = get(isAssigningInProgress);
						set_text(text_43, `$${$0 ?? ""}`);
					}, [() => formatCurrency(get(autoAssignOptionTotals).underfunded)]);
					delegated("click", button_36, () => runGroupAutoAssign("underfunded"));
					append($$anchor, div_104);
				};
				if_block(node_53, ($$render) => {
					if (!get(isCalculatingTotals) && get(autoAssignOptionTotals).underfunded > 0) $$render(consequent_36);
				});
				var div_105 = sibling(node_53, 2);
				each(div_105, 20, () => [
					{
						id: "assigned_last",
						label: "Assigned Last Month"
					},
					{
						id: "spent_last",
						label: "Spent Last Month"
					},
					{
						id: "avg_assigned",
						label: "Average Assigned"
					},
					{
						id: "avg_spent",
						label: "Average Spent"
					}
				], index, ($$anchor, opt) => {
					var button_37 = root_53();
					var span_37 = child(button_37);
					var text_44 = child(span_37, true);
					reset(span_37);
					var span_38 = sibling(span_37, 2);
					var text_45 = child(span_38, true);
					reset(span_38);
					reset(button_37);
					template_effect(($0) => {
						button_37.disabled = get(isAssigningInProgress);
						set_text(text_44, opt.label);
						set_text(text_45, $0);
					}, [() => get(isCalculatingTotals) ? "..." : `${formatCurrency(get(autoAssignOptionTotals)[opt.id] || 0)}`]);
					delegated("click", button_37, () => runGroupAutoAssign(opt.id));
					append($$anchor, button_37);
				});
				reset(div_105);
				var div_106 = sibling(div_105, 2);
				var node_54 = child(div_106);
				var consequent_37 = ($$anchor) => {
					var button_38 = root_54();
					var span_39 = sibling(child(button_38), 2);
					var text_46 = child(span_39, true);
					reset(span_39);
					reset(button_38);
					template_effect(($0) => {
						button_38.disabled = get(isAssigningInProgress);
						set_text(text_46, $0);
					}, [() => get(isCalculatingTotals) ? "..." : `-$${formatCurrency(get(autoAssignOptionTotals).reduce_overfunding || 0)}`]);
					delegated("click", button_38, () => runGroupAutoAssign("reduce_overfunding"));
					append($$anchor, button_38);
				};
				if_block(node_54, ($$render) => {
					if (!get(isCalculatingTotals) && get(autoAssignOptionTotals).reduce_overfunding > 0) $$render(consequent_37);
				});
				var button_39 = sibling(node_54, 2);
				var span_40 = sibling(child(button_39), 2);
				var text_47 = child(span_40, true);
				reset(span_40);
				reset(button_39);
				var button_40 = sibling(button_39, 2);
				reset(div_106);
				reset(div_103);
				template_effect(($0) => {
					button_39.disabled = get(isAssigningInProgress);
					set_text(text_47, $0);
					button_40.disabled = get(isAssigningInProgress);
				}, [() => get(isCalculatingTotals) ? "..." : `${formatCurrency(get(autoAssignOptionTotals).reset_available || 0)}`]);
				delegated("click", button_39, () => runGroupAutoAssign("reset_available"));
				delegated("click", button_40, () => runGroupAutoAssign("reset_assigned"));
				transition(3, div_103, () => slide, () => ({ duration: 150 }));
				append($$anchor, div_103);
			};
			if_block(node_52, ($$render) => {
				if (get(isAutoAssignSectionOpen)) $$render(consequent_38);
			});
			reset(div_101);
			var node_55 = sibling(div_101, 2);
			{
				const icon = ($$anchor) => {
					File_text($$anchor, { class: "h-3.5 w-3.5" });
				};
				InspectorCard(node_55, {
					title: "Group Notes",
					icon,
					children: ($$anchor, $$slotProps) => {
						var fragment_12 = root_56();
						var div_107 = first_child(fragment_12);
						var textarea_2 = child(div_107);
						remove_textarea_child(textarea_2);
						reset(div_107);
						var div_108 = sibling(div_107, 2);
						var button_41 = child(div_108);
						reset(div_108);
						delegated("keydown", textarea_2, handleGroupNoteKeyDown);
						bind_value(textarea_2, () => get(groupNoteText), ($$value) => set(groupNoteText, $$value));
						delegated("click", button_41, () => saveGroupSettings(get(inspectorGroupId), { note: get(groupNoteText) }));
						append($$anchor, fragment_12);
					},
					$$slots: {
						icon: true,
						default: true
					}
				});
			}
			template_effect(() => set_text(text_40, get(currentGroup)?.name || "Category Group"));
			delegated("click", button_28, (e) => {
				e.stopPropagation();
				handleCancelSelection();
			});
			delegated("click", div_88, (e) => {
				if (get(currentGroup) && get(currentGroup).group_id !== "hidden_group_virtual") {
					e.stopPropagation();
					openEditCategoryModal(get(currentGroup).group_id, get(currentGroup).name, e.currentTarget, true, !!get(currentGroup).hidden);
				}
			});
			delegated("click", button_30, () => set(isTargetSectionOpen, !get(isTargetSectionOpen)));
			delegated("click", button_35, () => set(isAutoAssignSectionOpen, !get(isAutoAssignSectionOpen)));
			append($$anchor, fragment_4);
		};
		var consequent_70 = ($$anchor) => {
			const status = /* @__PURE__ */ user_derived(() => get(selectedTargetStatus));
			var fragment_13 = comment();
			var node_56 = first_child(fragment_13);
			var consequent_69 = ($$anchor) => {
				var div_109 = root_58();
				var div_110 = child(div_109);
				var div_111 = child(div_110);
				var div_112 = child(div_111);
				var div_113 = child(div_112);
				var h1_2 = child(div_113);
				var text_48 = child(h1_2, true);
				reset(h1_2);
				reset(div_113);
				var button_42 = sibling(div_113, 2);
				reset(div_112);
				var button_43 = sibling(div_112, 2);
				X(child(button_43), { class: "h-3.5 w-3.5" });
				reset(button_43);
				reset(div_111);
				reset(div_110);
				var section = sibling(div_110, 2);
				var button_44 = child(section);
				var h2 = child(button_44);
				var span_41 = child(h2);
				var svg_1 = sibling(child(span_41));
				reset(span_41);
				var div_114 = sibling(span_41, 2);
				var node_58 = child(div_114);
				var consequent_43 = ($$anchor) => {
					const totalGoal = /* @__PURE__ */ user_derived(() => get(status).goal_target ?? 0);
					const activity = /* @__PURE__ */ user_derived(() => get(status).activity ?? 0);
					const numerator = /* @__PURE__ */ user_derived(() => get(status).goal_type === "MF" ? get(status).assigned : get(status).goal_type === "NEED" ? Math.max(0, get(status).balance - get(activity)) : get(status).balance);
					const progressPercent = /* @__PURE__ */ user_derived(() => get(totalGoal) > 0 ? get(numerator) / get(totalGoal) * 100 : 0);
					const isCompleted = /* @__PURE__ */ user_derived(() => get(progressPercent) >= 99.99);
					const isSnoozed = /* @__PURE__ */ user_derived(() => !!get(status).goal_snoozed_at);
					var fragment_14 = comment();
					var node_59 = first_child(fragment_14);
					var consequent_40 = ($$anchor) => {
						var svg_2 = root_60();
						var defs = child(svg_2);
						var clipPath = child(defs);
						reset(defs);
						var circle = sibling(defs, 2);
						reset(svg_2);
						template_effect(() => {
							set_attribute(clipPath, "id", `clip-inspect-${get(status).category.category_id ?? ""}-${get(inspectorMonth) ?? ""}`);
							set_attribute(circle, "clip-path", `url(#clip-inspect-${get(status).category.category_id ?? ""}-${get(inspectorMonth) ?? ""})`);
						});
						append($$anchor, svg_2);
					};
					var consequent_41 = ($$anchor) => {
						append($$anchor, root_61());
					};
					var consequent_42 = ($$anchor) => {
						var svg_4 = root_62();
						var defs_1 = child(svg_4);
						var clipPath_1 = child(defs_1);
						var path = child(clipPath_1);
						reset(clipPath_1);
						reset(defs_1);
						var circle_1 = sibling(defs_1, 2);
						reset(svg_4);
						template_effect(($0) => {
							set_attribute(clipPath_1, "id", `clip-inspect-${get(status).category.category_id ?? ""}-${get(inspectorMonth) ?? ""}`);
							set_attribute(path, "d", $0);
							set_attribute(circle_1, "clip-path", `url(#clip-inspect-${get(status).category.category_id ?? ""}-${get(inspectorMonth) ?? ""})`);
						}, [() => getProgressPiePath(get(progressPercent))]);
						append($$anchor, svg_4);
					};
					if_block(node_59, ($$render) => {
						if (get(isCompleted)) $$render(consequent_40);
						else if (get(isSnoozed)) $$render(consequent_41, 1);
						else if (get(progressPercent) > .005) $$render(consequent_42, 2);
					});
					append($$anchor, fragment_14);
				};
				if_block(node_58, ($$render) => {
					if (get(status).goal_type && get(status).goal_type !== "NONE") $$render(consequent_43);
				});
				var span_42 = sibling(node_58, 2);
				var text_49 = child(span_42, true);
				var text_50 = sibling(text_49, 2, true);
				reset(span_42);
				reset(div_114);
				reset(h2);
				reset(button_44);
				var node_60 = sibling(button_44, 2);
				var consequent_46 = ($$anchor) => {
					var div_115 = root_63();
					var div_116 = child(div_115);
					var div_117 = child(div_116);
					var div_118 = sibling(child(div_117), 2);
					var span_43 = child(div_118);
					var text_51 = child(span_43, true);
					var text_52 = sibling(text_51, 2, true);
					reset(span_43);
					reset(div_118);
					reset(div_117);
					var div_119 = sibling(div_117, 2);
					var div_120 = sibling(child(div_119), 2);
					var span_44 = child(div_120);
					var text_53 = child(span_44, true);
					var text_54 = sibling(text_53, 2, true);
					reset(span_44);
					reset(div_120);
					reset(div_119);
					var div_121 = sibling(div_119, 2);
					var div_122 = sibling(child(div_121), 2);
					var span_45 = child(div_122);
					var text_55 = child(span_45, true);
					var text_56 = sibling(text_55, 2, true);
					reset(span_45);
					reset(div_122);
					reset(div_121);
					var div_123 = sibling(div_121, 2);
					var div_124 = sibling(child(div_123), 2);
					var span_46 = child(div_124);
					var text_57 = child(span_46, true);
					var text_58 = sibling(text_57, 2, true);
					reset(span_46);
					reset(div_124);
					reset(div_123);
					reset(div_116);
					var node_61 = sibling(div_116, 2);
					var consequent_45 = ($$anchor) => {
						var div_125 = root_64();
						var div_126 = child(div_125);
						var a_1 = child(div_126);
						var text_59 = child(a_1);
						reset(a_1);
						var div_127 = sibling(a_1, 2);
						var span_47 = child(div_127);
						var text_60 = sibling(child(span_47), 2, true);
						reset(span_47);
						reset(div_127);
						reset(div_126);
						var node_62 = sibling(div_126, 2);
						var consequent_44 = ($$anchor) => {
							var div_128 = root_65();
							var div_129 = sibling(child(div_128), 2);
							var span_48 = child(div_129);
							var text_61 = child(span_48, true);
							var text_62 = sibling(text_61, 2, true);
							reset(span_48);
							reset(div_129);
							reset(div_128);
							template_effect(($0, $1) => {
								set_attribute(div_129, "title", `${get(status).balance + get(upcomingTotal) < 0 ? "-" : ""}$${$0 ?? ""}`);
								set_class(span_48, 1, `user-data currency tabular-nums ${get(status).balance + get(upcomingTotal) > 0 ? "positive" : get(status).balance + get(upcomingTotal) < 0 ? "negative" : "zero"}`);
								set_text(text_61, get(status).balance + get(upcomingTotal) < 0 ? "−" : "");
								set_text(text_62, $1);
							}, [() => formatCurrency(Math.abs(get(status).balance + get(upcomingTotal))), () => formatCurrency(get(status).balance + get(upcomingTotal))]);
							append($$anchor, div_128);
						};
						if_block(node_62, ($$render) => {
							if (!settingsService.enableScheduledInActivity) $$render(consequent_44);
						});
						reset(div_125);
						template_effect(($0, $1) => {
							set_text(text_59, `${get(upcomingCount) ?? ""} Upcoming Transaction${get(upcomingCount) > 1 ? "s" : ""}`);
							set_attribute(div_127, "title", `-$${$0 ?? ""}`);
							set_text(text_60, $1);
						}, [() => formatCurrency(Math.abs(get(upcomingTotal))), () => formatCurrency(Math.abs(get(upcomingTotal)))]);
						delegated("click", a_1, (e) => {
							e.preventDefault();
							openTransactionModal(get(status).category.category_id, get(status).category.name, get(inspectorMonth) || "", get(status).activity, false, e.currentTarget, true);
						});
						append($$anchor, div_125);
					};
					if_block(node_61, ($$render) => {
						if (get(upcomingCount) > 0) $$render(consequent_45);
					});
					reset(div_115);
					template_effect(($0, $1, $2, $3, $4, $5, $6, $7) => {
						set_attribute(div_118, "title", `${get(status).prevBalance < 0 ? "-" : ""}$${$0 ?? ""}`);
						set_text(text_51, get(status).prevBalance < 0 ? "-" : "");
						set_text(text_52, $1);
						set_attribute(div_120, "title", `${get(status).assigned < 0 ? "-" : ""}$${$2 ?? ""}`);
						set_text(text_53, get(status).assigned > 0 ? "+" : get(status).assigned < 0 ? "-" : "");
						set_text(text_54, $3);
						set_attribute(div_122, "title", `$${$4 ?? ""}`);
						set_class(span_45, 1, `user-data currency tabular-nums ${get(cashSpending) < 0 ? "negative" : "zero"}`);
						set_text(text_55, get(cashSpending) < 0 ? "−" : "");
						set_text(text_56, $5);
						set_attribute(div_124, "title", `$${$6 ?? ""}`);
						set_class(span_46, 1, `user-data currency tabular-nums ${get(creditSpending) < 0 ? "negative" : "zero"}`);
						set_text(text_57, get(creditSpending) < 0 ? "−" : "");
						set_text(text_58, $7);
					}, [
						() => formatCurrency(Math.abs(get(status).prevBalance)),
						() => formatCurrency(Math.abs(get(status).prevBalance)),
						() => formatCurrency(Math.abs(get(status).assigned)),
						() => formatCurrency(Math.abs(get(status).assigned)),
						() => formatCurrency(get(cashSpending)),
						() => formatCurrency(Math.abs(get(cashSpending))),
						() => formatCurrency(get(creditSpending)),
						() => formatCurrency(Math.abs(get(creditSpending)))
					]);
					transition(3, div_115, () => slide, () => ({ duration: 150 }));
					append($$anchor, div_115);
				};
				if_block(node_60, ($$render) => {
					if (get(isAvailableBalanceSectionOpen)) $$render(consequent_46);
				});
				reset(section);
				var section_1 = sibling(section, 2);
				var div_130 = child(section_1);
				var button_45 = child(div_130);
				var h2_1 = child(button_45);
				var span_49 = child(h2_1);
				var node_63 = child(span_49);
				var consequent_47 = ($$anchor) => {
					var svg_5 = root_66();
					template_effect(() => set_class(svg_5, 0, `icon-circle-progress complete mr-1.5 inline-block fill-current align-middle ${get(status).isMet || get(status).isOnTrack ? "positive" : "warning"}`));
					append($$anchor, svg_5);
				};
				var alternate_6 = ($$anchor) => {
					Target($$anchor, { class: "mr-1.5 inline-block h-4 w-4 align-middle text-[var(--labelSecondary,#a0a0a0)]" });
				};
				if_block(node_63, ($$render) => {
					if (get(status).hasTarget && get(status).appliesThisMonth) $$render(consequent_47);
					else $$render(alternate_6, -1);
				});
				var svg_6 = sibling(node_63, 4);
				reset(span_49);
				reset(h2_1);
				reset(button_45);
				var node_64 = sibling(button_45, 2);
				var consequent_65 = ($$anchor) => {
					var div_131 = root_68();
					var div_132 = child(div_131);
					var node_65 = child(div_132);
					var consequent_55 = ($$anchor) => {
						var div_133 = root_69();
						var div_134 = child(div_133);
						var div_135 = child(div_134);
						var dl = child(div_135);
						var dd = child(dl);
						var div_136 = child(dd);
						var button_46 = child(div_136);
						var button_47 = sibling(button_46, 2);
						var button_48 = sibling(button_47, 2);
						var button_49 = sibling(button_48, 2);
						reset(div_136);
						var dl_1 = sibling(div_136, 2);
						var dt = child(dl_1);
						var text_63 = child(dt, true);
						reset(dt);
						var dd_1 = sibling(dt, 2);
						var div_137 = child(dd_1);
						var div_138 = child(div_137);
						var input_4 = sibling(child(div_138), 2);
						remove_input_defaults(input_4);
						reset(div_138);
						reset(div_137);
						reset(dd_1);
						reset(dl_1);
						var node_66 = sibling(dl_1, 2);
						var consequent_48 = ($$anchor) => {
							var fragment_16 = root_70();
							var dl_2 = first_child(fragment_16);
							var dd_2 = sibling(child(dl_2), 2);
							var div_139 = child(dd_2);
							var select_2 = child(div_139);
							var option_6 = child(select_2);
							option_6.value = option_6.__value = 0;
							var option_7 = sibling(option_6);
							option_7.value = option_7.__value = 1;
							var option_8 = sibling(option_7);
							option_8.value = option_8.__value = 2;
							var option_9 = sibling(option_8);
							option_9.value = option_9.__value = 3;
							var option_10 = sibling(option_9);
							option_10.value = option_10.__value = 4;
							var option_11 = sibling(option_10);
							option_11.value = option_11.__value = 5;
							var option_12 = sibling(option_11);
							option_12.value = option_12.__value = 6;
							reset(select_2);
							reset(div_139);
							reset(dd_2);
							reset(dl_2);
							var dl_3 = sibling(dl_2, 2);
							var dd_3 = sibling(child(dl_3), 2);
							var div_140 = child(dd_3);
							var div_141 = child(div_140);
							var select_3 = child(div_141);
							var option_13 = child(select_3);
							var text_64 = child(option_13);
							reset(option_13);
							option_13.value = option_13.__value = "refill";
							var option_14 = sibling(option_13);
							var text_65 = child(option_14);
							reset(option_14);
							option_14.value = option_14.__value = "set_aside";
							reset(select_3);
							reset(div_141);
							reset(div_140);
							reset(dd_3);
							reset(dl_3);
							template_effect(($0, $1) => {
								set_text(text_64, `Refill up to $${$0 ?? ""}/week`);
								set_text(text_65, `Set aside another $${$1 ?? ""}/week`);
							}, [() => formatCurrency(parseTargetAmount(get(targetFormAmount))), () => formatCurrency(parseTargetAmount(get(targetFormAmount)))]);
							bind_select_value(select_2, () => get(targetFormDayOfWeek), ($$value) => set(targetFormDayOfWeek, $$value));
							bind_select_value(select_3, () => get(targetFormBehavior), ($$value) => set(targetFormBehavior, $$value));
							append($$anchor, fragment_16);
						};
						var consequent_49 = ($$anchor) => {
							var fragment_17 = root_71();
							var dl_4 = first_child(fragment_17);
							var dd_4 = sibling(child(dl_4), 2);
							var div_142 = child(dd_4);
							var select_4 = child(div_142);
							var option_15 = child(select_4);
							option_15.value = (option_15.__value = null, "");
							each(sibling(option_15), 16, () => Array.from({ length: 31 }, (_, i) => 31 - i), index, ($$anchor, d) => {
								var option_16 = root_72();
								var text_66 = child(option_16);
								reset(option_16);
								var option_16_value = {};
								template_effect(() => {
									set_text(text_66, `${d ?? ""}${d === 1 ? "st" : d === 2 ? "nd" : d === 3 ? "rd" : "th"}`);
									if (option_16_value !== (option_16_value = d)) option_16.value = (option_16.__value = d) ?? "";
								});
								append($$anchor, option_16);
							});
							reset(select_4);
							reset(div_142);
							reset(dd_4);
							reset(dl_4);
							var dl_5 = sibling(dl_4, 2);
							var dd_5 = sibling(child(dl_5), 2);
							var div_143 = child(dd_5);
							var div_144 = child(div_143);
							var select_5 = child(div_144);
							var option_17 = child(select_5);
							var text_67 = child(option_17);
							reset(option_17);
							option_17.value = option_17.__value = "refill";
							var option_18 = sibling(option_17);
							var text_68 = child(option_18);
							reset(option_18);
							option_18.value = option_18.__value = "set_aside";
							var option_19 = sibling(option_18);
							var text_69 = child(option_19);
							reset(option_19);
							option_19.value = option_19.__value = "balance";
							reset(select_5);
							reset(div_144);
							reset(div_143);
							reset(dd_5);
							reset(dl_5);
							template_effect(($0, $1, $2) => {
								set_text(text_67, `Refill up to $${$0 ?? ""}`);
								set_text(text_68, `Set aside another $${$1 ?? ""}`);
								set_text(text_69, `Have a balance of $${$2 ?? ""}`);
							}, [
								() => formatCurrency(parseTargetAmount(get(targetFormAmount))),
								() => formatCurrency(parseTargetAmount(get(targetFormAmount))),
								() => formatCurrency(parseTargetAmount(get(targetFormAmount)))
							]);
							bind_select_value(select_4, () => get(targetFormDayOfMonth), ($$value) => set(targetFormDayOfMonth, $$value));
							bind_select_value(select_5, () => get(targetFormBehavior), ($$value) => set(targetFormBehavior, $$value));
							append($$anchor, fragment_17);
						};
						var consequent_50 = ($$anchor) => {
							var fragment_18 = root_73();
							var dl_6 = first_child(fragment_18);
							var dd_6 = sibling(child(dl_6), 2);
							var div_145 = child(dd_6);
							var div_146 = child(div_145);
							var input_5 = child(div_146);
							remove_input_defaults(input_5);
							reset(div_146);
							reset(div_145);
							reset(dd_6);
							reset(dl_6);
							var dl_7 = sibling(dl_6, 2);
							var dd_7 = sibling(child(dl_7), 2);
							var div_147 = child(dd_7);
							var div_148 = child(div_147);
							var select_6 = child(div_148);
							var option_20 = child(select_6);
							var text_70 = child(option_20);
							reset(option_20);
							option_20.value = option_20.__value = "refill";
							var option_21 = sibling(option_20);
							var text_71 = child(option_21);
							reset(option_21);
							option_21.value = option_21.__value = "set_aside";
							var option_22 = sibling(option_21);
							var text_72 = child(option_22);
							reset(option_22);
							option_22.value = option_22.__value = "balance";
							reset(select_6);
							reset(div_148);
							reset(div_147);
							reset(dd_7);
							reset(dl_7);
							template_effect(($0, $1, $2) => {
								set_text(text_70, `Refill up to $${$0 ?? ""}`);
								set_text(text_71, `Set aside another $${$1 ?? ""}`);
								set_text(text_72, `Have a balance of $${$2 ?? ""}`);
							}, [
								() => formatCurrency(parseTargetAmount(get(targetFormAmount))),
								() => formatCurrency(parseTargetAmount(get(targetFormAmount))),
								() => formatCurrency(parseTargetAmount(get(targetFormAmount)))
							]);
							bind_value(input_5, () => get(targetFormDate), ($$value) => set(targetFormDate, $$value));
							bind_select_value(select_6, () => get(targetFormBehavior), ($$value) => set(targetFormBehavior, $$value));
							append($$anchor, fragment_18);
						};
						var consequent_52 = ($$anchor) => {
							var fragment_19 = root_74();
							var dl_8 = first_child(fragment_19);
							var dd_8 = sibling(child(dl_8), 2);
							var div_149 = child(dd_8);
							var div_150 = child(div_149);
							var select_7 = child(div_150);
							var option_23 = child(select_7);
							var text_73 = child(option_23);
							reset(option_23);
							option_23.value = option_23.__value = "refill";
							var option_24 = sibling(option_23);
							var text_74 = child(option_24);
							reset(option_24);
							option_24.value = option_24.__value = "set_aside";
							var option_25 = sibling(option_24);
							var text_75 = child(option_25);
							reset(option_25);
							option_25.value = option_25.__value = "balance";
							reset(select_7);
							reset(div_150);
							reset(div_149);
							reset(dd_8);
							reset(dl_8);
							var dl_9 = sibling(dl_8, 2);
							var dd_9 = sibling(child(dl_9), 2);
							var div_151 = child(dd_9);
							var div_152 = child(div_151);
							var input_6 = child(div_152);
							remove_input_defaults(input_6);
							reset(div_152);
							reset(div_151);
							reset(dd_9);
							reset(dl_9);
							var div_153 = sibling(dl_9, 2);
							var button_50 = child(div_153);
							reset(div_153);
							var node_68 = sibling(div_153, 2);
							var consequent_51 = ($$anchor) => {
								var dl_10 = root_75();
								var dd_10 = sibling(child(dl_10), 2);
								var div_154 = child(dd_10);
								var select_8 = child(div_154);
								each(select_8, 20, () => Array.from({ length: 11 }, (_, i) => i + 1), index, ($$anchor, freq) => {
									var option_26 = root_76();
									var text_76 = child(option_26, true);
									reset(option_26);
									var option_26_value = {};
									template_effect(() => {
										set_text(text_76, freq);
										if (option_26_value !== (option_26_value = freq)) option_26.value = (option_26.__value = freq) ?? "";
									});
									append($$anchor, option_26);
								});
								reset(select_8);
								reset(div_154);
								var div_155 = sibling(div_154, 2);
								var select_9 = child(div_155);
								var option_27 = child(select_9);
								option_27.value = option_27.__value = 1;
								var option_28 = sibling(option_27);
								option_28.value = option_28.__value = 2;
								reset(select_9);
								reset(div_155);
								reset(dd_10);
								reset(dl_10);
								bind_select_value(select_8, () => get(targetFormCadenceFreq), ($$value) => set(targetFormCadenceFreq, $$value));
								bind_select_value(select_9, () => get(targetFormCadenceUnit), ($$value) => set(targetFormCadenceUnit, $$value));
								append($$anchor, dl_10);
							};
							if_block(node_68, ($$render) => {
								if (get(targetFormRepeat)) $$render(consequent_51);
							});
							template_effect(($0, $1, $2) => {
								set_text(text_73, `Fill up to $${$0 ?? ""}`);
								set_text(text_74, `Set aside another $${$1 ?? ""}`);
								set_text(text_75, `Have a balance of $${$2 ?? ""}`);
								set_class(button_50, 1, `ynab-switch ${get(targetFormRepeat) ? "on" : "off"} cursor-pointer`);
								set_attribute(button_50, "aria-checked", get(targetFormRepeat));
							}, [
								() => formatCurrency(parseTargetAmount(get(targetFormAmount))),
								() => formatCurrency(parseTargetAmount(get(targetFormAmount))),
								() => formatCurrency(parseTargetAmount(get(targetFormAmount)))
							]);
							bind_select_value(select_7, () => get(targetFormBehavior), ($$value) => set(targetFormBehavior, $$value));
							bind_value(input_6, () => get(targetFormDate), ($$value) => set(targetFormDate, $$value));
							delegated("click", button_50, () => set(targetFormRepeat, !get(targetFormRepeat)));
							append($$anchor, fragment_19);
						};
						if_block(node_66, ($$render) => {
							if (get(targetFrequency) === "weekly") $$render(consequent_48);
							else if (get(targetFrequency) === "monthly") $$render(consequent_49, 1);
							else if (get(targetFrequency) === "yearly") $$render(consequent_50, 2);
							else if (get(targetFrequency) === "custom") $$render(consequent_52, 3);
						});
						reset(dd);
						reset(dl);
						var node_69 = sibling(dl, 2);
						var consequent_53 = ($$anchor) => {
							var div_156 = root_77();
							var button_51 = child(div_156);
							var span_50 = sibling(child(button_51), 2);
							var strong_7 = sibling(child(span_50));
							var text_77 = child(strong_7, true);
							reset(strong_7);
							var span_51 = sibling(strong_7, 2);
							var text_78 = child(span_51, true);
							reset(span_51);
							reset(span_50);
							reset(button_51);
							reset(div_156);
							template_effect(($0, $1, $2, $3) => {
								set_class(button_51, 1, `ynab-switch ${$0 ?? ""} cursor-pointer text-left`);
								set_attribute(button_51, "aria-checked", $1);
								set_text(text_77, $2);
								set_text(text_78, $3);
							}, [
								() => get(targetFormCreationMonth) === get(inspectorMonth).slice(0, 7) ? "on" : "off",
								() => get(targetFormCreationMonth) === get(inspectorMonth).slice(0, 7),
								() => formatMonthHeader(get(inspectorMonth)),
								() => get(targetFormCreationMonth) === get(inspectorMonth).slice(0, 7) ? `Will activate immediately in ${formatMonthHeader(get(inspectorMonth))}` : `Currently scheduled for ${formatMonthHeader(get(targetOriginalCreationMonth))}`
							]);
							delegated("click", button_51, () => {
								if (get(targetFormCreationMonth) === get(inspectorMonth).slice(0, 7)) set(targetFormCreationMonth, get(targetOriginalCreationMonth), true);
								else if (get(inspectorMonth)) set(targetFormCreationMonth, get(inspectorMonth).slice(0, 7), true);
							});
							append($$anchor, div_156);
						};
						var d_2 = /* @__PURE__ */ user_derived(() => get(targetOriginalCreationMonth) && get(inspectorMonth) && get(targetOriginalCreationMonth) > get(inspectorMonth).slice(0, 7));
						if_block(node_69, ($$render) => {
							if (get(d_2)) $$render(consequent_53);
						});
						reset(div_135);
						var div_157 = sibling(div_135, 2);
						var div_158 = child(div_157);
						var div_159 = child(div_158);
						var node_70 = child(div_159);
						var consequent_54 = ($$anchor) => {
							var button_52 = root_78();
							delegated("click", button_52, deleteTarget);
							append($$anchor, button_52);
						};
						if_block(node_70, ($$render) => {
							if (get(status).hasTarget) $$render(consequent_54);
						});
						reset(div_159);
						var div_160 = sibling(div_159, 2);
						var button_53 = child(div_160);
						var button_54 = sibling(button_53, 2);
						reset(div_160);
						reset(div_158);
						reset(div_157);
						reset(div_134);
						reset(div_133);
						template_effect(() => {
							set_class(button_46, 1, `segmented-control-button frequency-group-button ${get(targetFrequency) === "weekly" ? "selected" : ""}`);
							set_attribute(button_46, "aria-selected", get(targetFrequency) === "weekly");
							set_class(button_47, 1, `segmented-control-button frequency-group-button ${get(targetFrequency) === "monthly" ? "selected" : ""}`);
							set_attribute(button_47, "aria-selected", get(targetFrequency) === "monthly");
							set_class(button_48, 1, `segmented-control-button frequency-group-button ${get(targetFrequency) === "yearly" ? "selected" : ""}`);
							set_attribute(button_48, "aria-selected", get(targetFrequency) === "yearly");
							set_class(button_49, 1, `segmented-control-button frequency-group-button ${get(targetFrequency) === "custom" ? "selected" : ""}`);
							set_attribute(button_49, "aria-selected", get(targetFrequency) === "custom");
							set_text(text_63, get(targetFrequency) === "custom" ? "Amount" : "I need");
						});
						delegated("click", button_46, () => setTargetFrequency("weekly"));
						delegated("click", button_47, () => setTargetFrequency("monthly"));
						delegated("click", button_48, () => setTargetFrequency("yearly"));
						delegated("click", button_49, () => setTargetFrequency("custom"));
						delegated("input", input_4, handleTargetAmountInput);
						event("blur", input_4, handleTargetAmountBlur);
						delegated("keydown", input_4, handleTargetAmountKeyDown);
						bind_value(input_4, () => get(targetFormAmount), ($$value) => set(targetFormAmount, $$value));
						delegated("click", button_53, () => set(isTargetEditMode, false));
						delegated("click", button_54, saveTarget);
						append($$anchor, div_133);
					};
					var alternate_11 = ($$anchor) => {
						var fragment_20 = comment();
						var node_71 = first_child(fragment_20);
						var consequent_56 = ($$anchor) => {
							var div_161 = root_80();
							var button_55 = sibling(child(div_161), 2);
							reset(div_161);
							delegated("click", button_55, () => openEditTargetMode(get(status)));
							append($$anchor, div_161);
						};
						var consequent_58 = ($$anchor) => {
							var div_162 = root_81();
							var div_163 = child(div_162);
							Calendar(child(div_163), { class: "h-4.5 w-4.5" });
							reset(div_163);
							var div_164 = sibling(div_163, 2);
							var h5 = child(div_164);
							var text_79 = child(h5);
							reset(h5);
							var p_1 = sibling(h5, 2);
							var text_80 = child(p_1);
							reset(p_1);
							reset(div_164);
							var div_165 = sibling(div_164, 2);
							var node_73 = child(div_165);
							var consequent_57 = ($$anchor) => {
								var button_56 = root_82();
								var span_52 = child(button_56);
								var text_81 = child(span_52);
								reset(span_52);
								Arrow_right(sibling(span_52, 2), { class: "h-3 w-3" });
								reset(button_56);
								template_effect(($0) => set_text(text_81, `Go to ${$0 ?? ""}`), [() => formatMonthHeader(get(status).goal_creation_month)]);
								delegated("click", button_56, () => {
									if (get(isTransitioningView) || !get(status).goal_creation_month) return;
									const rawCreation = get(status).goal_creation_month;
									const matchMonth = get(allMonths).find((m) => m.startsWith(rawCreation.slice(0, 7)));
									if (matchMonth) {
										set(anchorMonthStr, matchMonth, true);
										set(selectedMonth, matchMonth, true);
										set(inspectorMonth, matchMonth, true);
										scrollToMonth(matchMonth, "smooth");
									}
								});
								append($$anchor, button_56);
							};
							if_block(node_73, ($$render) => {
								if (get(status).goal_creation_month) $$render(consequent_57);
							});
							var button_57 = sibling(node_73, 2);
							reset(div_165);
							reset(div_162);
							template_effect(($0, $1, $2) => {
								set_text(text_79, `Target Starts in ${$0 ?? ""}`);
								set_text(text_80, `A target begins in ${$1 ?? ""}. None is active for ${$2 ?? ""}.`);
							}, [
								() => get(status).goal_creation_month ? formatMonthHeader(get(status).goal_creation_month) : "Future Month",
								() => get(status).goal_creation_month ? formatMonthHeader(get(status).goal_creation_month) : "a future month",
								() => get(inspectorMonth) ? formatMonthHeader(get(inspectorMonth)) : "this month"
							]);
							delegated("click", button_57, () => openEditTargetMode(get(status)));
							append($$anchor, div_162);
						};
						var alternate_10 = ($$anchor) => {
							const texts = /* @__PURE__ */ user_derived(() => getTargetInspectorTexts(get(status)));
							var fragment_21 = root_83();
							var div_166 = first_child(fragment_21);
							var div_167 = child(div_166);
							var h2_2 = child(div_167);
							var text_82 = child(h2_2, true);
							reset(h2_2);
							var div_168 = sibling(h2_2, 2);
							var text_83 = child(div_168, true);
							reset(div_168);
							reset(div_167);
							reset(div_166);
							var div_169 = sibling(div_166, 4);
							var div_170 = child(div_169);
							var node_75 = child(div_170);
							var consequent_59 = ($$anchor) => {
								var fragment_22 = root_84();
								next(2);
								append($$anchor, fragment_22);
							};
							var consequent_60 = ($$anchor) => {
								var fragment_23 = root_85();
								var span_53 = first_child(fragment_23);
								var span_54 = child(span_53);
								var text_84 = child(span_54, true);
								reset(span_54);
								next();
								reset(span_53);
								var div_171 = sibling(span_53, 2);
								var div_172 = child(div_171);
								var div_173 = sibling(div_172, 2);
								reset(div_171);
								template_effect(($0) => {
									set_text(text_84, get(status).percent);
									set_style(div_171, get(status).percent > 50 ? "clip: rect(auto, auto, auto, auto);" : "clip: rect(0px, 1em, 1em, 0.5em);");
									set_style(div_172, `transform: rotate(${$0 ?? ""}deg);`);
									set_style(div_173, `transform: rotate(${get(status).percent > 50 ? 180 : 0}deg);`);
								}, [() => Math.round(get(status).percent * 3.6)]);
								append($$anchor, fragment_23);
							};
							var alternate_7 = ($$anchor) => {
								var fragment_24 = root_86();
								var span_55 = first_child(fragment_24);
								var span_56 = child(span_55);
								var text_85 = child(span_56, true);
								reset(span_56);
								next();
								reset(span_55);
								var div_174 = sibling(span_55, 2);
								var div_175 = child(div_174);
								var div_176 = sibling(div_175, 2);
								reset(div_174);
								template_effect(($0) => {
									set_text(text_85, get(status).percent);
									set_style(div_174, get(status).percent > 50 ? "clip: rect(auto, auto, auto, auto);" : "clip: rect(0px, 1em, 1em, 0.5em);");
									set_style(div_175, `transform: rotate(${$0 ?? ""}deg);`);
									set_style(div_176, `transform: rotate(${get(status).percent > 50 ? 180 : 0}deg);`);
								}, [() => Math.round(get(status).percent * 3.6)]);
								append($$anchor, fragment_24);
							};
							if_block(node_75, ($$render) => {
								if (get(status).isMet) $$render(consequent_59);
								else if (get(status).isOnTrack) $$render(consequent_60, 1);
								else $$render(alternate_7, -1);
							});
							next(2);
							reset(div_170);
							reset(div_169);
							var div_177 = sibling(div_169, 2);
							var div_178 = child(div_177);
							var node_76 = child(div_178);
							var consequent_61 = ($$anchor) => {
								append($$anchor, text("You've met your target!"));
							};
							var consequent_62 = ($$anchor) => {
								append($$anchor, text("You're on track to meet your target!"));
							};
							var alternate_8 = ($$anchor) => {
								var text_88 = text();
								template_effect(($0) => set_text(text_88, `You need $${$0 ?? ""} more
																							this month.`), [() => formatCurrency(get(status).monthlyNeedsMore)]);
								append($$anchor, text_88);
							};
							if_block(node_76, ($$render) => {
								if (get(status).isMet) $$render(consequent_61);
								else if (get(status).isOnTrack) $$render(consequent_62, 1);
								else $$render(alternate_8, -1);
							});
							reset(div_178);
							reset(div_177);
							var div_179 = sibling(div_177, 2);
							var div_180 = child(div_179);
							var div_181 = child(div_180);
							var node_77 = child(div_181);
							var consequent_63 = ($$anchor) => {
								var text_89 = text();
								template_effect(($0) => set_text(text_89, `Balance Needed${$0 ?? ""}`), [() => get(status).goal_target_month ? ` by ${formatMonthHeader(get(status).goal_target_month)}` : ""]);
								append($$anchor, text_89);
							};
							var alternate_9 = ($$anchor) => {
								append($$anchor, text("Amount to Assign This Month"));
							};
							if_block(node_77, ($$render) => {
								if (get(status).isBalanceGoal) $$render(consequent_63);
								else $$render(alternate_9, -1);
							});
							reset(div_181);
							var div_182 = sibling(div_181, 2);
							var span_57 = child(div_182);
							var text_91 = sibling(child(span_57), 1, true);
							reset(span_57);
							reset(div_182);
							reset(div_180);
							var div_183 = sibling(div_180, 2);
							var div_184 = child(div_183);
							var text_92 = child(div_184, true);
							reset(div_184);
							var div_185 = sibling(div_184, 2);
							var span_58 = child(div_185);
							var text_93 = sibling(child(span_58), 1, true);
							reset(span_58);
							reset(div_185);
							reset(div_183);
							var div_186 = sibling(div_183, 4);
							var div_187 = sibling(child(div_186), 2);
							var span_59 = child(div_187);
							var text_94 = sibling(child(span_59), 1, true);
							reset(span_59);
							reset(div_187);
							reset(div_186);
							reset(div_179);
							var button_58 = sibling(div_179, 2);
							var node_78 = sibling(button_58, 2);
							var consequent_64 = ($$anchor) => {
								var div_188 = root_92();
								var button_59 = child(div_188);
								var span_60 = sibling(button_59, 2);
								var a_2 = child(span_60);
								reset(span_60);
								reset(div_188);
								template_effect(() => {
									set_class(button_59, 1, `ynab-switch ${get(status).goal_snoozed_at ? "on" : "off"} cursor-pointer`);
									set_attribute(button_59, "aria-checked", !!get(status).goal_snoozed_at);
								});
								delegated("click", button_59, toggleSnooze);
								delegated("click", a_2, (e) => e.preventDefault());
								append($$anchor, div_188);
							};
							var d_3 = /* @__PURE__ */ user_derived(() => get(inspectorMonth) && get(inspectorMonth).slice(0, 7) === currentMonthStr.slice(0, 7));
							if_block(node_78, ($$render) => {
								if (get(d_3)) $$render(consequent_64);
							});
							template_effect(($0, $1, $2) => {
								set_text(text_82, get(texts).behavior);
								set_text(text_83, get(texts).byDate);
								set_class(div_177, 1, `impact-message ${get(status).isMet || get(status).isOnTrack ? "positive" : "warning"}`);
								set_class(span_57, 1, `user-data currency tabular-nums ${get(status).isMet || get(status).isOnTrack ? "positive" : "warning"}`);
								set_text(text_91, $0);
								set_text(text_92, get(status).isBalanceGoal ? "Current Balance" : "Assigned So Far");
								set_text(text_93, $1);
								set_class(span_59, 1, `user-data currency tabular-nums ${get(status).isMet ? "zero" : get(status).isOnTrack ? "" : "warning"}`);
								set_text(text_94, $2);
							}, [
								() => formatCurrency(get(status).isBalanceGoal ? get(status).goal_target ?? 0 : get(status).required),
								() => formatCurrency(get(status).isBalanceGoal ? get(status).balance : get(status).assigned),
								() => formatCurrency(get(status).needsMore)
							]);
							delegated("click", button_58, () => openEditTargetMode(get(status)));
							append($$anchor, fragment_21);
						};
						if_block(node_71, ($$render) => {
							if (!get(status).hasTarget) $$render(consequent_56);
							else if (!get(status).appliesThisMonth) $$render(consequent_58, 1);
							else $$render(alternate_10, -1);
						});
						append($$anchor, fragment_20);
					};
					if_block(node_65, ($$render) => {
						if (get(isTargetEditMode)) $$render(consequent_55);
						else $$render(alternate_11, -1);
					});
					reset(div_132);
					reset(div_131);
					transition(3, div_131, () => slide, () => ({ duration: 150 }));
					append($$anchor, div_131);
				};
				if_block(node_64, ($$render) => {
					if (get(isTargetSectionOpen)) $$render(consequent_65);
				});
				reset(div_130);
				reset(section_1);
				var section_2 = sibling(section_1, 2);
				var button_60 = child(section_2);
				var h2_3 = child(button_60);
				var span_61 = child(h2_3);
				var svg_7 = sibling(child(span_61), 4);
				reset(span_61);
				reset(h2_3);
				reset(button_60);
				var node_79 = sibling(button_60, 2);
				var consequent_68 = ($$anchor) => {
					var div_189 = root_93();
					var div_190 = child(div_189);
					var node_80 = child(div_190);
					var consequent_66 = ($$anchor) => {
						var div_191 = root_94();
						var button_61 = child(div_191);
						var div_192 = sibling(child(button_61), 2);
						var strong_8 = child(div_192);
						var span_62 = child(strong_8);
						var text_95 = sibling(child(span_62), 1, true);
						reset(span_62);
						reset(strong_8);
						reset(div_192);
						reset(button_61);
						reset(div_191);
						template_effect(($0, $1) => {
							button_61.disabled = get(isAssigningInProgress);
							set_attribute(strong_8, "title", `$${$0 ?? ""}`);
							set_text(text_95, $1);
						}, [() => formatCurrency(get(autoAssignOptionTotals).underfunded || 0), () => formatCurrency(get(autoAssignOptionTotals).underfunded)]);
						delegated("click", button_61, () => runAutoAssign("underfunded"));
						append($$anchor, div_191);
					};
					if_block(node_80, ($$render) => {
						if (!get(isCalculatingTotals) && get(autoAssignOptionTotals).underfunded > 0) $$render(consequent_66);
					});
					var div_193 = sibling(node_80, 2);
					var div_194 = child(div_193);
					var button_62 = child(div_194);
					var div_195 = sibling(child(button_62), 2);
					var strong_9 = child(div_195);
					var span_63 = child(strong_9);
					var text_96 = sibling(child(span_63), 1, true);
					reset(span_63);
					reset(strong_9);
					reset(div_195);
					reset(button_62);
					var button_63 = sibling(button_62, 2);
					var div_196 = sibling(child(button_63), 2);
					var strong_10 = child(div_196);
					var span_64 = child(strong_10);
					var text_97 = sibling(child(span_64), 1, true);
					reset(span_64);
					reset(strong_10);
					reset(div_196);
					reset(button_63);
					var button_64 = sibling(button_63, 2);
					var div_197 = sibling(child(button_64), 2);
					var strong_11 = child(div_197);
					var span_65 = child(strong_11);
					var text_98 = sibling(child(span_65), 1, true);
					reset(span_65);
					reset(strong_11);
					reset(div_197);
					reset(button_64);
					var button_65 = sibling(button_64, 2);
					var div_198 = sibling(child(button_65), 2);
					var strong_12 = child(div_198);
					var span_66 = child(strong_12);
					var text_99 = sibling(child(span_66), 1, true);
					reset(span_66);
					reset(strong_12);
					reset(div_198);
					reset(button_65);
					reset(div_194);
					var div_199 = sibling(div_194, 2);
					var button_66 = child(div_199);
					var div_200 = sibling(child(button_66), 2);
					var strong_13 = child(div_200);
					var span_67 = child(strong_13);
					var text_100 = sibling(child(span_67), 1, true);
					reset(span_67);
					reset(strong_13);
					reset(div_200);
					reset(button_66);
					var button_67 = sibling(button_66, 2);
					var node_81 = sibling(button_67, 2);
					var consequent_67 = ($$anchor) => {
						var button_68 = root_95();
						var div_201 = sibling(child(button_68), 2);
						var strong_14 = child(div_201);
						var span_68 = child(strong_14);
						var text_101 = sibling(child(span_68), 2, true);
						reset(span_68);
						reset(strong_14);
						reset(div_201);
						reset(button_68);
						template_effect(($0, $1) => {
							button_68.disabled = get(isAssigningInProgress);
							set_attribute(strong_14, "title", `-$${$0 ?? ""}`);
							set_text(text_101, $1);
						}, [() => formatCurrency(get(autoAssignOptionTotals).reduce_overfunding || 0), () => formatCurrency(get(autoAssignOptionTotals).reduce_overfunding || 0)]);
						delegated("click", button_68, () => runAutoAssign("reduce_overfunding"));
						append($$anchor, button_68);
					};
					if_block(node_81, ($$render) => {
						if (!get(isCalculatingTotals) && get(autoAssignOptionTotals).reduce_overfunding > 0) $$render(consequent_67);
					});
					reset(div_199);
					reset(div_193);
					reset(div_190);
					reset(div_189);
					template_effect(($0, $1, $2, $3, $4, $5, $6, $7, $8, $9) => {
						button_62.disabled = get(isAssigningInProgress);
						set_attribute(strong_9, "title", `$${$0 ?? ""}`);
						set_text(text_96, $1);
						button_63.disabled = get(isAssigningInProgress);
						set_attribute(strong_10, "title", `$${$2 ?? ""}`);
						set_text(text_97, $3);
						button_64.disabled = get(isAssigningInProgress);
						set_attribute(strong_11, "title", `$${$4 ?? ""}`);
						set_text(text_98, $5);
						button_65.disabled = get(isAssigningInProgress);
						set_attribute(strong_12, "title", `$${$6 ?? ""}`);
						set_text(text_99, $7);
						button_66.disabled = get(isAssigningInProgress);
						set_attribute(strong_13, "title", `$${$8 ?? ""}`);
						set_text(text_100, $9);
						button_67.disabled = get(isAssigningInProgress);
					}, [
						() => formatCurrency(get(autoAssignOptionTotals).assigned_last || 0),
						() => get(isCalculatingTotals) ? "..." : formatCurrency(get(autoAssignOptionTotals).assigned_last || 0),
						() => formatCurrency(get(autoAssignOptionTotals).spent_last || 0),
						() => get(isCalculatingTotals) ? "..." : formatCurrency(get(autoAssignOptionTotals).spent_last || 0),
						() => formatCurrency(get(autoAssignOptionTotals).avg_assigned || 0),
						() => get(isCalculatingTotals) ? "..." : formatCurrency(get(autoAssignOptionTotals).avg_assigned || 0),
						() => formatCurrency(get(autoAssignOptionTotals).avg_spent || 0),
						() => get(isCalculatingTotals) ? "..." : formatCurrency(get(autoAssignOptionTotals).avg_spent || 0),
						() => formatCurrency(get(autoAssignOptionTotals).reset_available || 0),
						() => get(isCalculatingTotals) ? "..." : formatCurrency(get(autoAssignOptionTotals).reset_available || 0)
					]);
					delegated("click", button_62, () => runAutoAssign("assigned_last"));
					delegated("click", button_63, () => runAutoAssign("spent_last"));
					delegated("click", button_64, () => runAutoAssign("avg_assigned"));
					delegated("click", button_65, () => runAutoAssign("avg_spent"));
					delegated("click", button_66, () => runAutoAssign("reset_available"));
					delegated("click", button_67, () => runAutoAssign("reset_assigned"));
					transition(3, div_189, () => slide, () => ({ duration: 150 }));
					append($$anchor, div_189);
				};
				if_block(node_79, ($$render) => {
					if (get(isAutoAssignSectionOpen)) $$render(consequent_68);
				});
				reset(section_2);
				var section_3 = sibling(section_2, 2);
				var div_202 = child(section_3);
				var p_2 = sibling(child(div_202), 2);
				var textarea_3 = child(p_2);
				remove_textarea_child(textarea_3);
				effect(() => bind_value(textarea_3, () => get(editingNoteValue), ($$value) => set(editingNoteValue, $$value)));
				action(textarea_3, ($$node, $$action_arg) => autoResize?.($$node, $$action_arg), () => ({
					value: get(editingNoteValue),
					isEditing: get(isEditingNote)
				}));
				reset(p_2);
				reset(div_202);
				reset(section_3);
				reset(div_109);
				template_effect(($0, $1) => {
					set_text(text_48, get(status).category.name);
					set_attribute(button_42, "aria-label", `Edit category: ${get(status).category.name ?? ""}`);
					set_attribute(button_44, "aria-expanded", get(isAvailableBalanceSectionOpen));
					set_class(svg_1, 0, `ynab-new-icon card-chevron ml-1 transition-transform ${get(isAvailableBalanceSectionOpen) ? "rotate-0" : "-rotate-90"}`);
					set_class(div_114, 1, `ynab-new-budget-available-number js-budget-available-number user-data flex cursor-pointer items-center gap-1 ${$0 ?? ""}`);
					set_class(span_42, 1, `user-data currency tabular-nums ${get(status).balance > 0 ? "positive" : get(status).balance < 0 ? "negative" : "zero"}`);
					set_text(text_49, get(status).balance < 0 ? "-" : "");
					set_text(text_50, $1);
					set_attribute(button_45, "aria-expanded", get(isTargetSectionOpen));
					set_class(svg_6, 0, `ynab-new-icon card-chevron ml-1 transition-transform ${get(isTargetSectionOpen) ? "rotate-0" : "-rotate-90"}`);
					set_attribute(button_60, "aria-expanded", get(isAutoAssignSectionOpen));
					set_class(svg_7, 0, `ynab-new-icon card-chevron ml-1 transition-transform ${get(isAutoAssignSectionOpen) ? "rotate-0" : "-rotate-90"}`);
					set_class(div_202, 1, `inspector-notes ${get(isEditingNote) ? "is-editing" : ""}`);
					textarea_3.readOnly = !get(isEditingNote);
					set_class(textarea_3, 1, clsx(get(isEditingNote) ? "is-editing" : ""));
				}, [() => getAvailablePillClass(get(status).balance, get(status), !!get(status).goal_snoozed_at), () => formatCurrency(Math.abs(get(status).balance))]);
				delegated("click", div_112, (e) => {
					e.stopPropagation();
					openEditCategoryModal(get(status).category.category_id, get(status).category.name, e.currentTarget, false, !!get(status).category.hidden);
				});
				delegated("click", button_42, (e) => {
					e.stopPropagation();
					openEditCategoryModal(get(status).category.category_id, get(status).category.name, e.currentTarget, false, !!get(status).category.hidden);
				});
				delegated("click", button_43, (e) => {
					e.stopPropagation();
					handleCancelSelection();
				});
				delegated("click", button_44, () => set(isAvailableBalanceSectionOpen, !get(isAvailableBalanceSectionOpen)));
				delegated("click", div_114, (e) => {
					e.stopPropagation();
					openMoveMoneyModal(get(status).category.category_id, get(status).category.name, get(inspectorMonth) || currentMonthStr, get(status).balance, e.currentTarget);
				});
				delegated("click", button_45, () => set(isTargetSectionOpen, !get(isTargetSectionOpen)));
				delegated("click", button_60, () => set(isAutoAssignSectionOpen, !get(isAutoAssignSectionOpen)));
				delegated("mousedown", div_202, (e) => e.stopPropagation());
				delegated("mouseup", div_202, (e) => e.stopPropagation());
				delegated("click", div_202, (e) => e.stopPropagation());
				event("mouseenter", div_202, () => set(isMouseOverNotesCard, true));
				event("mouseleave", div_202, () => set(isMouseOverNotesCard, false));
				delegated("mousedown", textarea_3, (e) => {
					if (!get(isEditingNote)) {
						set(editingNoteValue, parseCategoryNote(get(status).category.note).userNote, true);
						set(isEditingNote, true);
					} else e.stopPropagation();
				});
				delegated("mouseup", textarea_3, (e) => {
					if (get(isEditingNote)) e.stopPropagation();
				});
				delegated("click", textarea_3, (e) => {
					if (get(isEditingNote)) e.stopPropagation();
				});
				delegated("keydown", textarea_3, (e) => {
					if (e.key === "Enter" && !e.shiftKey) {
						e.preventDefault();
						saveCategoryNote();
						set(isEditingNote, false);
					} else if (e.key === "Escape") set(isEditingNote, false);
				});
				append($$anchor, div_109);
			};
			if_block(node_56, ($$render) => {
				if (get(status)) $$render(consequent_69);
			});
			append($$anchor, fragment_13);
		};
		var alternate_14 = ($$anchor) => {
			var fragment_27 = root_96();
			var div_203 = first_child(fragment_27);
			var div_204 = child(div_203);
			var button_69 = sibling(child(div_204), 2);
			X(child(button_69), { class: "h-3.5 w-3.5" });
			reset(button_69);
			reset(div_204);
			var h4_1 = sibling(div_204, 2);
			var text_102 = child(h4_1);
			reset(h4_1);
			reset(div_203);
			var div_205 = sibling(div_203, 2);
			var button_70 = child(div_205);
			var div_206 = child(button_70);
			var node_83 = child(div_206);
			var consequent_71 = ($$anchor) => {
				var fragment_28 = root_97();
				Refresh_cw(first_child(fragment_28), { class: "h-3.5 w-3.5 animate-spin text-indigo-400" });
				next(2);
				append($$anchor, fragment_28);
			};
			var alternate_12 = ($$anchor) => {
				var fragment_29 = root_98();
				Sparkles(first_child(fragment_29), { class: "h-3.5 w-3.5 animate-pulse text-indigo-400" });
				next(2);
				append($$anchor, fragment_29);
			};
			if_block(node_83, ($$render) => {
				if (get(isAssigningInProgress)) $$render(consequent_71);
				else $$render(alternate_12, -1);
			});
			reset(div_206);
			var node_86 = sibling(div_206, 2);
			var consequent_72 = ($$anchor) => {
				Chevron_down($$anchor, { class: "h-3.5 w-3.5 text-slate-500" });
			};
			var alternate_13 = ($$anchor) => {
				Chevron_right($$anchor, { class: "h-3.5 w-3.5 text-slate-500" });
			};
			if_block(node_86, ($$render) => {
				if (get(isAutoAssignSectionOpen)) $$render(consequent_72);
				else $$render(alternate_13, -1);
			});
			reset(button_70);
			var node_87 = sibling(button_70, 2);
			var consequent_75 = ($$anchor) => {
				var div_207 = root_101();
				var node_88 = child(div_207);
				var consequent_73 = ($$anchor) => {
					var div_208 = root_102();
					var button_71 = child(div_208);
					var span_69 = sibling(child(button_71), 2);
					var text_103 = child(span_69);
					reset(span_69);
					reset(button_71);
					reset(div_208);
					template_effect(($0) => {
						button_71.disabled = get(isAssigningInProgress);
						set_text(text_103, `$${$0 ?? ""}`);
					}, [() => formatCurrency(get(autoAssignOptionTotals).underfunded)]);
					delegated("click", button_71, () => runAutoAssign("underfunded"));
					append($$anchor, div_208);
				};
				if_block(node_88, ($$render) => {
					if (!get(isCalculatingTotals) && get(autoAssignOptionTotals).underfunded > 0) $$render(consequent_73);
				});
				var div_209 = sibling(node_88, 2);
				each(div_209, 20, () => [
					{
						id: "assigned_last",
						label: "Assigned Last Month"
					},
					{
						id: "spent_last",
						label: "Spent Last Month"
					},
					{
						id: "avg_assigned",
						label: "Average Assigned"
					},
					{
						id: "avg_spent",
						label: "Average Spent"
					}
				], index, ($$anchor, opt) => {
					var button_72 = root_103();
					var span_70 = child(button_72);
					var text_104 = child(span_70, true);
					reset(span_70);
					var span_71 = sibling(span_70, 2);
					var text_105 = child(span_71, true);
					reset(span_71);
					reset(button_72);
					template_effect(($0) => {
						button_72.disabled = get(isAssigningInProgress);
						set_text(text_104, opt.label);
						set_text(text_105, $0);
					}, [() => get(isCalculatingTotals) ? "..." : `$${formatCurrency(get(autoAssignOptionTotals)[opt.id] || 0)}`]);
					delegated("click", button_72, () => runAutoAssign(opt.id));
					append($$anchor, button_72);
				});
				reset(div_209);
				var div_210 = sibling(div_209, 2);
				var node_89 = child(div_210);
				var consequent_74 = ($$anchor) => {
					var button_73 = root_104();
					var span_72 = sibling(child(button_73), 2);
					var text_106 = child(span_72, true);
					reset(span_72);
					reset(button_73);
					template_effect(($0) => {
						button_73.disabled = get(isAssigningInProgress);
						set_text(text_106, $0);
					}, [() => get(isCalculatingTotals) ? "..." : `-$${formatCurrency(get(autoAssignOptionTotals).reduce_overfunding || 0)}`]);
					delegated("click", button_73, () => runAutoAssign("reduce_overfunding"));
					append($$anchor, button_73);
				};
				if_block(node_89, ($$render) => {
					if (!get(isCalculatingTotals) && get(autoAssignOptionTotals).reduce_overfunding > 0) $$render(consequent_74);
				});
				var button_74 = sibling(node_89, 2);
				var span_73 = sibling(child(button_74), 2);
				var text_107 = child(span_73, true);
				reset(span_73);
				reset(button_74);
				var button_75 = sibling(button_74, 2);
				reset(div_210);
				var button_76 = sibling(div_210, 2);
				reset(div_207);
				template_effect(($0) => {
					button_74.disabled = get(isAssigningInProgress);
					set_text(text_107, $0);
					button_75.disabled = get(isAssigningInProgress);
					button_76.disabled = get(isAssigningInProgress);
				}, [() => get(isCalculatingTotals) ? "..." : `$${formatCurrency(get(autoAssignOptionTotals).reset_available || 0)}`]);
				delegated("click", button_74, () => runAutoAssign("reset_available"));
				delegated("click", button_75, () => runAutoAssign("reset_assigned"));
				delegated("click", button_76, handleCancelSelection);
				transition(3, div_207, () => slide, () => ({ duration: 150 }));
				append($$anchor, div_207);
			};
			if_block(node_87, ($$render) => {
				if (get(isAutoAssignSectionOpen)) $$render(consequent_75);
			});
			reset(div_205);
			var div_211 = sibling(div_205, 2);
			var p_3 = sibling(child(div_211), 2);
			var text_108 = child(p_3);
			reset(p_3);
			next(4);
			reset(div_211);
			template_effect(($0) => {
				set_text(text_102, `${get(inspectorCategoryIds).size ?? ""} Categories Selected`);
				set_text(text_108, `Applying auto-assign will recalculate targets or averages for all ${get(inspectorCategoryIds).size ?? ""}
													selected categories in ${$0 ?? ""} at once.`);
			}, [() => formatMonthHeader(get(inspectorMonth) || "")]);
			delegated("click", button_69, (e) => {
				e.stopPropagation();
				handleCancelSelection();
			});
			delegated("click", button_70, () => set(isAutoAssignSectionOpen, !get(isAutoAssignSectionOpen)));
			append($$anchor, fragment_27);
		};
		if_block(node_39, ($$render) => {
			if (get(inspectorGroupId)) $$render(consequent_39);
			else if (get(inspectorCategoryIds).size === 1) $$render(consequent_70, 1);
			else $$render(alternate_14, -1);
		});
		reset(aside);
		reset(th_5);
		template_effect(($0, $1, $2) => {
			set_style(th_2, `top: ${get(monthHeaderRowHeight) ?? ""}px;`);
			set_class(th_2, 1, `sticky-border-b sticky z-20 w-[135px] px-1.5 py-2 text-right ${get(solidBg) ?? ""}`);
			set_attribute(button_27, "aria-checked", $0);
			set_class(svg, 0, `ynab-new-icon ynab-checkbox-button-square ${$1 ?? ""}`);
			set_style(th_3, `top: ${get(monthHeaderRowHeight) ?? ""}px;`);
			set_class(th_3, 1, `sticky-border-b sticky z-20 w-[105px] px-1.5 py-2 text-right ${get(solidBg) ?? ""} relative`);
			set_attribute(th_3, "title", get(monthStats)[mDate]?.hasScheduledActivity ? "Includes scheduled transactions (planning)" : "");
			set_style(th_4, `top: ${get(monthHeaderRowHeight) ?? ""}px;`);
			set_class(th_4, 1, `sticky-border-r-b sticky z-20 w-[115px] px-1.5 py-2 text-right ${get(solidBg) ?? ""} relative`);
			set_attribute(th_4, "title", get(monthStats)[mDate]?.hasScheduledAvailable ? "Includes scheduled transactions (planning)" : "");
			set_class(th_5, 1, `ynab-inspector-cell sticky border-slate-800 text-left ${get(solidBg) ?? ""} relative align-middle select-text ${get(isInspectorVisible) ? "z-20 overflow-visible border-r-4 border-r-slate-800" : "z-20 overflow-hidden"}`);
			set_style(th_5, `top: ${get(monthHeaderRowHeight) ?? ""}px; transition: ${get(isMobileMode) ? "none" : "opacity 0.3s cubic-bezier(0.4, 0, 0.2, 1)"}; opacity: ${get(isInspectorVisible) ? 1 : 0}; pointer-events: ${get(isInspectorVisible) ? "auto" : "none"}; width: ${(get(inspectorMonth) === mDate ? get(activeInspectorWidth) : 0) ?? ""}px; min-width: ${(get(inspectorMonth) === mDate ? get(activeInspectorWidth) : 0) ?? ""}px; max-width: ${(get(inspectorMonth) === mDate ? get(activeInspectorWidth) : 0) ?? ""}px; padding: 0;`);
			set_style(aside, `width: ${get(maxInspectorWidth) ?? ""}px; max-width: ${get(maxInspectorWidth) ?? ""}px; height: ${get(tableWrapperHeight) - get(tableHeaderHeight)}px; max-height: ${get(tableWrapperHeight) - get(tableHeaderHeight)}px; opacity: ${get(activeInspectorWidth) / get(maxInspectorWidth)}; pointer-events: ${get(selectedCategoryIds).size > 0 || get(selectedGroupId) ? "auto" : "none"}; clip-path: inset(0px ${$2 ?? ""}px 0px 0px); will-change: opacity, clip-path; background-color: var(--backgroundGroupedPrimary, var(--bg-inspector, #f6f7f8));`);
		}, [
			() => isMonthChecked(mDate),
			() => isMonthChecked(mDate) ? "is-checked" : "",
			() => Math.max(0, get(maxInspectorWidth) - get(activeInspectorWidth))
		]);
		delegated("click", button_27, (e) => {
			e.stopPropagation();
			handleSelectAllMonth(mDate, !isMonthChecked(mDate));
		});
		append($$anchor, fragment_3);
	});
	reset(tr_2);
	reset(thead);
	var tbody_1 = sibling(thead);
	var node_90 = child(tbody_1);
	var consequent_77 = ($$anchor) => {
		var tr_3 = root_105();
		each(sibling(child(tr_3)), 18, () => get(visibleMonths), (mStr) => mStr, ($$anchor, mStr) => {
			const stats = /* @__PURE__ */ user_derived(() => get(uncategorizedMonthStats)[mStr] || {
				activity: 0,
				balance: 0
			});
			const isCurrent = /* @__PURE__ */ user_derived(() => mStr === currentMonthStr);
			const isOdd = /* @__PURE__ */ user_derived(() => parseInt(mStr.split("-")[1]) % 2 === 1);
			const bgClass = /* @__PURE__ */ user_derived(() => get(isCurrent) ? "bg-indigo-500/[0.02]" : get(isOdd) ? "bg-ynab-cell-odd" : "bg-transparent");
			const hoverClass = /* @__PURE__ */ user_derived(() => "group-hover:bg-ynab-row-hover");
			const isInspectorVisible = /* @__PURE__ */ user_derived(() => get(inspectorMonth) === mStr);
			var fragment_32 = root_106();
			var td_5 = first_child(fragment_32);
			var td_6 = sibling(td_5, 2);
			var node_92 = child(td_6);
			var consequent_76 = ($$anchor) => {
				var div_212 = root_107();
				var button_77 = child(div_212);
				var span_74 = child(button_77);
				var bdi_4 = child(span_74);
				var text_109 = child(bdi_4);
				reset(bdi_4);
				var text_110 = sibling(bdi_4, 1, true);
				reset(span_74);
				reset(button_77);
				reset(div_212);
				template_effect(($0) => {
					set_class(span_74, 1, `user-data currency tabular-nums ${get(stats).activity < 0 ? "zero" : ""} font-medium`);
					set_text(text_109, `${get(stats).activity < 0 ? "-" : ""}$`);
					set_text(text_110, $0);
				}, [() => formatCurrency(Math.abs(get(stats).activity))]);
				delegated("click", button_77, (e) => {
					e.stopPropagation();
					openTransactionModal("uncategorized", "Uncategorized Transactions", mStr, get(stats).activity, false, e.currentTarget);
				});
				append($$anchor, div_212);
			};
			var alternate_15 = ($$anchor) => {
				append($$anchor, root_108());
			};
			if_block(node_92, ($$render) => {
				if (get(stats).activity !== 0) $$render(consequent_76);
				else $$render(alternate_15, -1);
			});
			reset(td_6);
			var td_7 = sibling(td_6, 2);
			var div_214 = child(td_7);
			var div_215 = child(div_214);
			var text_111 = child(div_215);
			reset(div_215);
			reset(div_214);
			reset(td_7);
			var td_8 = sibling(td_7, 2);
			template_effect(($0) => {
				set_class(td_5, 1, `border-standard-b relative px-1.5 py-1.5 align-middle transition-colors duration-150 ${get(bgClass) ?? ""} ${get(hoverClass) ?? ""} text-center font-medium text-slate-500 select-none`);
				set_class(td_6, 1, `border-standard-b relative px-1.5 py-1.5 text-right align-middle ${get(bgClass) ?? ""} ${get(hoverClass) ?? ""} cursor-pointer transition-colors duration-150`);
				set_class(td_7, 1, `border-standard-b border-standard-r relative px-1.5 py-1.5 text-right align-middle ${get(bgClass) ?? ""} ${get(hoverClass) ?? ""} cursor-pointer transition-colors duration-150`);
				set_class(div_215, 1, `ynab-new-budget-available-number user-data max-w-fit tabular-nums transition duration-150 select-none ${get(stats).balance > 0 ? "positive" : get(stats).balance < 0 ? "negative" : "zero"} font-semibold`);
				set_text(text_111, `${get(stats).balance < 0 ? "-" : ""}$${$0 ?? ""}`);
				set_class(td_8, 1, `overflow-hidden bg-slate-950/15 align-middle ${get(bgClass) ?? ""} ${get(hoverClass) ?? ""} border-slate-800 ${get(isInspectorVisible) ? "border-r-4 border-r-slate-800" : ""}`);
			}, [() => formatCurrency(Math.abs(get(stats).balance))]);
			append($$anchor, fragment_32);
		});
		reset(tr_3);
		append($$anchor, tr_3);
	};
	if_block(node_90, ($$render) => {
		if (get(showUncategorizedRow)) $$render(consequent_77);
	});
	each(sibling(node_90), 17, () => get(gridData), index, ($$anchor, group) => {
		var fragment_33 = root_109();
		var tr_4 = first_child(fragment_33);
		var td_9 = child(tr_4);
		var div_216 = child(td_9);
		var node_94 = child(div_216);
		var consequent_78 = ($$anchor) => {
			Refresh_cw($$anchor, { class: "mr-1 h-3.5 w-3.5 animate-spin text-[color:var(--labelPrimary)]" });
		};
		var alternate_17 = ($$anchor) => {
			var button_78 = root_111();
			var node_95 = child(button_78);
			var consequent_79 = ($$anchor) => {
				Chevron_right($$anchor, { class: "h-3.5 w-3.5" });
			};
			var d_4 = /* @__PURE__ */ user_derived(() => isGroupCollapsed(get(group).group.group_id));
			var alternate_16 = ($$anchor) => {
				Chevron_down($$anchor, { class: "h-3.5 w-3.5" });
			};
			if_block(node_95, ($$render) => {
				if (get(d_4)) $$render(consequent_79);
				else $$render(alternate_16, -1);
			});
			reset(button_78);
			template_effect(($0) => set_attribute(button_78, "title", $0), [() => isGroupCollapsed(get(group).group.group_id) ? "Expand group" : "Collapse group"]);
			delegated("click", button_78, (e) => {
				e.stopPropagation();
				toggleGroupCollapse(get(group).group.group_id);
			});
			append($$anchor, button_78);
		};
		if_block(node_94, ($$render) => {
			if (get(isHiddenGroupLoading)) $$render(consequent_78);
			else $$render(alternate_17, -1);
		});
		var div_217 = sibling(node_94, 2);
		var div_218 = child(div_217);
		var div_219 = child(div_218);
		var button_79 = child(div_219);
		var text_112 = child(button_79, true);
		reset(button_79);
		reset(div_219);
		reset(div_218);
		var node_96 = sibling(div_218, 2);
		var consequent_80 = ($$anchor) => {
			var button_80 = root_114();
			delegated("click", button_80, (e) => {
				e.stopPropagation();
				openAddCategoryModal(get(group).group.group_id, get(group).group.name, e.currentTarget);
			});
			append($$anchor, button_80);
		};
		if_block(node_96, ($$render) => {
			if (get(group).group.group_id !== "hidden_group_virtual") $$render(consequent_80);
		});
		reset(div_217);
		reset(div_216);
		reset(td_9);
		each(sibling(td_9), 18, () => get(visibleMonths), (mStr) => mStr, ($$anchor, mStr) => {
			const isCurrent = /* @__PURE__ */ user_derived(() => mStr === currentMonthStr);
			const isOdd = /* @__PURE__ */ user_derived(() => parseInt(mStr.split("-")[1]) % 2 === 1);
			const bgClass = /* @__PURE__ */ user_derived(() => get(isCurrent) ? "bg-ynab-group-current" : get(isOdd) ? "bg-ynab-group-odd" : "bg-ynab-group-even");
			const hoverClass = /* @__PURE__ */ user_derived(() => "group-hover:bg-ynab-sticky-group-cat-hover");
			const groupTotals = /* @__PURE__ */ user_derived(() => (() => {
				let budgeted = 0;
				let activity = 0;
				let balance = 0;
				let hasSchedActivity = false;
				let hasSchedAvailable = false;
				get(group).summaryRows.forEach((r) => {
					const b = r.budgets[mStr];
					if (b) {
						budgeted += b.budgeted;
						activity += b.activity;
						balance += b.balance;
						if (settingsService.enableScheduledInActivity) {
							const key = `${r.category.category_id}_${mStr}`;
							if ((get(scheduledCategoryMonthSums).get(key) || 0) !== 0) hasSchedActivity = true;
							const rawB = get(rawMonthlyBudgetsMap).get(key);
							const rawBalance = rawB ? rawB.balance : 0;
							if (Math.abs(b.balance - rawBalance) > .001) hasSchedAvailable = true;
						}
					}
				});
				return {
					budgeted,
					activity,
					balance,
					hasSchedActivity,
					hasSchedAvailable
				};
			})());
			const isInspectorVisible = /* @__PURE__ */ user_derived(() => get(inspectorMonth) === mStr);
			var fragment_37 = root_115();
			var td_10 = first_child(fragment_37);
			var div_220 = child(td_10);
			var div_221 = child(div_220);
			var button_81 = child(div_221);
			var svg_8 = child(button_81);
			var use = child(svg_8);
			reset(svg_8);
			reset(button_81);
			reset(div_221);
			var node_98 = sibling(div_221, 2);
			var consequent_81 = ($$anchor) => {
				var fragment_38 = root_116();
				var button_82 = first_child(fragment_38);
				Link(child(button_82), { class: "h-3.5 w-3.5" });
				reset(button_82);
				var div_222 = sibling(button_82, 2);
				var div_223 = child(div_222);
				var div_224 = child(div_223);
				var input_7 = child(div_224);
				remove_input_defaults(input_7);
				reset(div_224);
				reset(div_223);
				reset(div_222);
				template_effect(($0) => set_value(input_7, $0), [() => getGroupBudgetAmount(get(group).group.group_id, mStr) === null ? "" : formatCurrency(getGroupBudgetAmount(get(group).group.group_id, mStr))]);
				delegated("click", button_82, (e) => {
					e.stopPropagation();
					handleUnlockGroup(get(group).group.group_id, mStr, get(group).group.name);
				});
				event("blur", input_7, (e) => handleGroupBudgetBlur(e, get(group).group.group_id, mStr, getGroupBudgetAmount(get(group).group.group_id, mStr) || 0, get(group).group.name));
				delegated("keydown", input_7, (e) => handleGroupBudgetKeyDown(e, get(group).group.group_id, mStr, getGroupBudgetAmount(get(group).group.group_id, mStr) || 0, get(group).group.name));
				delegated("click", input_7, (e) => {
					e.stopPropagation();
					handleSelectGroupInspector(get(group).group.group_id, mStr);
				});
				event("focus", input_7, (e) => {
					handleSelectGroupInspector(get(group).group.group_id, mStr);
					e.currentTarget.select();
				});
				append($$anchor, fragment_38);
			};
			var d_5 = /* @__PURE__ */ user_derived(() => isGroupBudgeted(get(group).group.group_id, mStr));
			var alternate_18 = ($$anchor) => {
				var fragment_39 = root_117();
				var button_83 = first_child(fragment_39);
				Unlink(child(button_83), { class: "h-3.5 w-3.5" });
				reset(button_83);
				var div_225 = sibling(button_83, 2);
				var span_75 = child(div_225);
				var text_113 = child(span_75, true);
				var text_114 = sibling(text_113, 2, true);
				reset(span_75);
				reset(div_225);
				template_effect(($0) => {
					set_text(text_113, get(groupTotals).budgeted < 0 ? "-" : "");
					set_text(text_114, $0);
				}, [() => formatCurrency(Math.abs(get(groupTotals).budgeted))]);
				delegated("click", button_83, (e) => {
					e.stopPropagation();
					enableGroupBudget(get(group).group.group_id, mStr, get(groupTotals).budgeted, get(group).group.name);
					handleSelectGroupInspector(get(group).group.group_id, mStr);
				});
				append($$anchor, fragment_39);
			};
			if_block(node_98, ($$render) => {
				if (get(d_5)) $$render(consequent_81);
				else $$render(alternate_18, -1);
			});
			reset(div_220);
			reset(td_10);
			var td_11 = sibling(td_10, 2);
			var node_101 = child(td_11);
			var consequent_82 = ($$anchor) => {
				append($$anchor, root_118());
			};
			if_block(node_101, ($$render) => {
				if (get(groupTotals).hasSchedActivity) $$render(consequent_82);
			});
			var node_102 = sibling(node_101, 2);
			var consequent_83 = ($$anchor) => {
				var div_226 = root_119();
				var button_84 = child(div_226);
				var span_77 = child(button_84);
				var bdi_5 = child(span_77);
				var text_115 = child(bdi_5);
				reset(bdi_5);
				var text_116 = sibling(bdi_5, 1, true);
				reset(span_77);
				reset(button_84);
				reset(div_226);
				template_effect(($0) => {
					set_class(span_77, 1, `user-data currency tabular-nums ${get(groupTotals).activity < 0 ? "zero" : ""} font-bold`);
					set_text(text_115, `${get(groupTotals).activity < 0 ? "-" : ""}$`);
					set_text(text_116, $0);
				}, [() => formatCurrency(Math.abs(get(groupTotals).activity))]);
				delegated("click", button_84, (e) => {
					e.stopPropagation();
					openTransactionModal(get(group).group.group_id, get(group).group.name, mStr, get(groupTotals).activity, true, e.currentTarget);
				});
				append($$anchor, div_226);
			};
			var alternate_19 = ($$anchor) => {
				append($$anchor, root_120());
			};
			if_block(node_102, ($$render) => {
				if (get(groupTotals).activity !== 0 || get(groupTotals).hasSchedActivity) $$render(consequent_83);
				else $$render(alternate_19, -1);
			});
			reset(td_11);
			var td_12 = sibling(td_11, 2);
			var node_103 = child(td_12);
			var consequent_84 = ($$anchor) => {
				append($$anchor, root_121());
			};
			if_block(node_103, ($$render) => {
				if (get(groupTotals).hasSchedAvailable) $$render(consequent_84);
			});
			var div_228 = sibling(node_103, 2);
			var div_229 = child(div_228);
			var text_117 = child(div_229);
			reset(div_229);
			reset(div_228);
			reset(td_12);
			var td_13 = sibling(td_12, 2);
			template_effect(($0, $1, $2, $3) => {
				set_class(td_10, 1, `border-standard-b px-1.5 py-1.5 align-middle ${get(bgClass) ?? ""} ${get(hoverClass) ?? ""} cursor-pointer transition-colors duration-150`);
				set_attribute(button_81, "aria-checked", $0);
				set_class(svg_8, 0, `ynab-new-icon ynab-checkbox-button-square ${$1 ?? ""}`);
				set_attribute(use, "href", $2);
				set_class(td_11, 1, `border-standard-b relative px-1.5 py-1.5 text-right align-middle ${get(bgClass) ?? ""} ${get(hoverClass) ?? ""} cursor-pointer transition-colors duration-150`);
				set_attribute(td_11, "title", get(groupTotals).hasSchedActivity ? "Includes scheduled transactions (planning)" : "");
				set_class(td_12, 1, `border-standard-b border-standard-r relative px-1.5 py-1.5 text-right align-middle ${get(bgClass) ?? ""} ${get(hoverClass) ?? ""} cursor-pointer transition-colors duration-150`);
				set_attribute(td_12, "title", get(groupTotals).hasSchedAvailable ? "Includes scheduled transactions (planning)" : "");
				set_class(div_229, 1, `ynab-new-budget-available-number user-data max-w-fit tabular-nums transition duration-150 select-none ${get(groupTotals).balance > 0 ? "positive" : get(groupTotals).balance < 0 ? "negative" : "zero"} font-bold`);
				set_text(text_117, `${get(groupTotals).balance < 0 ? "-" : ""}$${$3 ?? ""}`);
				set_class(td_13, 1, `overflow-hidden bg-slate-950/15 align-middle ${get(bgClass) ?? ""} ${get(hoverClass) ?? ""} border-slate-800 ${get(isInspectorVisible) ? "border-r-4 border-r-slate-800" : ""}`);
			}, [
				() => isGroupChecked(get(group).group.group_id, mStr),
				() => isGroupChecked(get(group).group.group_id, mStr) ? "is-checked" : isGroupIndeterminate(get(group).group.group_id, mStr) ? "is-partial" : "",
				() => isGroupIndeterminate(get(group).group.group_id, mStr) && !isGroupChecked(get(group).group.group_id, mStr) ? "#icon_sprite_minus" : "#icon_sprite_check",
				() => formatCurrency(Math.abs(get(groupTotals).balance))
			]);
			delegated("click", td_10, (e) => {
				handleSelectGroupInspector(get(group).group.group_id, mStr);
				if (isGroupBudgeted(get(group).group.group_id, mStr)) {
					const target = e.target;
					if (target && target.tagName !== "INPUT") {
						const currentTarget = e.currentTarget;
						if (currentTarget) {
							const input = currentTarget.querySelector("input[type=\"text\"]");
							if (input) input.focus({ preventScroll: true });
						}
					}
				}
			});
			delegated("click", button_81, (e) => {
				e.stopPropagation();
				handleSelectGroup(get(group).group.group_id, mStr, !isGroupChecked(get(group).group.group_id, mStr));
			});
			delegated("click", td_11, () => handleSelectGroupInspector(get(group).group.group_id, mStr));
			delegated("click", td_12, (e) => {
				e.stopPropagation();
				handleSelectGroupInspector(get(group).group.group_id, mStr);
			});
			append($$anchor, fragment_37);
		});
		reset(tr_4);
		var node_104 = sibling(tr_4, 2);
		var consequent_93 = ($$anchor) => {
			var fragment_40 = comment();
			var node_105 = first_child(fragment_40);
			var consequent_85 = ($$anchor) => {
				var tr_5 = root_123();
				var td_14 = child(tr_5);
				reset(tr_5);
				template_effect(() => set_attribute(td_14, "colspan", 1 + get(visibleMonths).length * 4));
				append($$anchor, tr_5);
			};
			var alternate_22 = ($$anchor) => {
				var fragment_41 = comment();
				each(first_child(fragment_41), 17, () => get(group).rows, index, ($$anchor, row) => {
					const isRowSelected = /* @__PURE__ */ user_derived(() => get(selectedMonth) && get(selectedCategoryIds).has(get(row).category.category_id));
					var tr_6 = root_125();
					var td_15 = child(tr_6);
					var div_230 = child(td_15);
					var div_231 = child(div_230);
					var div_232 = child(div_231);
					var div_233 = child(div_232);
					var button_85 = child(div_233);
					var text_118 = child(button_85, true);
					reset(button_85);
					reset(div_233);
					reset(div_232);
					reset(div_231);
					reset(div_230);
					reset(td_15);
					each(sibling(td_15), 18, () => get(visibleMonths), (mStr) => mStr, ($$anchor, mStr) => {
						const budget = /* @__PURE__ */ user_derived(() => get(row).budgets[mStr] || {
							budgeted: 0,
							activity: 0,
							balance: 0
						});
						const qStatus = /* @__PURE__ */ user_derived(() => getCellQueueStatus(get(row).category.category_id, mStr));
						const isCurrent = /* @__PURE__ */ user_derived(() => mStr === currentMonthStr);
						const isOdd = /* @__PURE__ */ user_derived(() => parseInt(mStr.split("-")[1]) % 2 === 1);
						const bgClass = /* @__PURE__ */ user_derived(() => get(isCurrent) ? "bg-indigo-500/[0.02]" : get(isOdd) ? "bg-ynab-cell-odd" : "bg-transparent");
						const hoverClass = /* @__PURE__ */ user_derived(() => "group-hover:bg-ynab-row-hover");
						const tStatus = /* @__PURE__ */ user_derived(() => getCellTargetStatus(get(row).category, mStr));
						const hasSchedActivity = /* @__PURE__ */ user_derived(() => settingsService.enableScheduledInActivity && (get(scheduledCategoryMonthSums).get(`${get(row).category.category_id}_${mStr}`) || 0) !== 0);
						const hasTransactions = /* @__PURE__ */ user_derived(() => get(budget).activity !== 0 || get(hasSchedActivity) || budgetRepository.activityHasTransactions.has(`${get(row).category.category_id}_${mStr}`));
						const rawB = /* @__PURE__ */ user_derived(() => get(rawMonthlyBudgetsMap).get(`${get(row).category.category_id}_${mStr}`));
						const rawBalance = /* @__PURE__ */ user_derived(() => get(rawB) ? get(rawB).balance : 0);
						const hasSchedAvailable = /* @__PURE__ */ user_derived(() => settingsService.enableScheduledInActivity && Math.abs(get(budget).balance - get(rawBalance)) > .001);
						const isInspectorVisible = /* @__PURE__ */ user_derived(() => get(inspectorMonth) === mStr);
						var fragment_42 = root_126();
						var node_108 = first_child(fragment_42);
						{
							let $0 = /* @__PURE__ */ user_derived(() => isGroupBudgeted(get(row).category.group_id, mStr));
							let $1 = /* @__PURE__ */ user_derived(() => get(selectedMonth) === mStr && get(selectedCategoryIds).has(get(row).category.category_id));
							BudgetCell(node_108, {
								get categoryId() {
									return get(row).category.category_id;
								},
								get month() {
									return mStr;
								},
								get budgeted() {
									return get(budget).budgeted;
								},
								get qStatus() {
									return get(qStatus);
								},
								get disabled() {
									return get($0);
								},
								get bgClass() {
									return get(bgClass);
								},
								hoverClass: get(hoverClass),
								get selectedMonth() {
									return get(selectedMonth);
								},
								get selectedCategoryIds() {
									return get(selectedCategoryIds);
								},
								get isCurrentlyChecked() {
									return get($1);
								},
								onSelectCellRowClick: (e) => {
									if (isGroupBudgeted(get(row).category.group_id, mStr)) {
										handleSelectCellRowClick(get(row).category.category_id, mStr);
										return;
									}
									const target = e.target;
									if (target && target.tagName !== "INPUT") {
										const currentTarget = e.currentTarget;
										if (currentTarget) {
											const input = currentTarget.querySelector("input[type=\"text\"]");
											if (input) input.focus({ preventScroll: true });
										}
									}
								},
								onSelectCell: (checked) => handleSelectCell(get(row).category.category_id, mStr, checked),
								onFocus: (e) => handleCellFocus(e, get(row).category.category_id, mStr),
								onInput: handleCellInput,
								onBlur: (e) => handleCellBlur(e, get(row).category.category_id, mStr, get(budget).budgeted, get(row).category.name),
								onKeyDown: (e) => handleCellKeyDown(e, get(row).category.category_id, mStr, get(budget).budgeted, get(row).category.name),
								get activeEditingCell() {
									return get(activeEditingCell);
								},
								set activeEditingCell($$value) {
									set(activeEditingCell, $$value, true);
								},
								get currentExpression() {
									return get(currentExpression);
								},
								set currentExpression($$value) {
									set(currentExpression, $$value, true);
								},
								get isMathModeActive() {
									return get(isMathModeActive);
								},
								set isMathModeActive($$value) {
									set(isMathModeActive, $$value);
								},
								get liveCalculationResult() {
									return get(liveCalculationResult);
								},
								set liveCalculationResult($$value) {
									set(liveCalculationResult, $$value);
								},
								get liveCalculationError() {
									return get(liveCalculationError);
								},
								set liveCalculationError($$value) {
									set(liveCalculationError, $$value);
								},
								children: ($$anchor, $$slotProps) => {
									var fragment_43 = comment();
									var node_109 = first_child(fragment_43);
									var consequent_86 = ($$anchor) => {
										{
											let $0 = /* @__PURE__ */ user_derived(() => !!get(budget)?.goal_snoozed_at);
											GoalProgressBar($$anchor, {
												get tStatus() {
													return get(tStatus);
												},
												get budget() {
													return get(budget);
												},
												get isSnoozed() {
													return get($0);
												},
												get width() {
													return $animatedMonthWidth();
												},
												get category() {
													return get(row).category;
												}
											});
										}
									};
									if_block(node_109, ($$render) => {
										if (get(tStatus) !== null && !get(tStatus).isGroupTarget) $$render(consequent_86);
									});
									append($$anchor, fragment_43);
								},
								$$slots: { default: true }
							});
						}
						var td_16 = sibling(node_108, 2);
						var node_110 = child(td_16);
						var consequent_87 = ($$anchor) => {
							append($$anchor, root_129());
						};
						if_block(node_110, ($$render) => {
							if (get(hasSchedActivity)) $$render(consequent_87);
						});
						var node_111 = sibling(node_110, 2);
						var consequent_88 = ($$anchor) => {
							var div_234 = root_130();
							var button_86 = child(div_234);
							var span_80 = child(button_86);
							var bdi_6 = child(span_80);
							var text_119 = child(bdi_6);
							reset(bdi_6);
							var text_120 = sibling(bdi_6, 1, true);
							reset(span_80);
							reset(button_86);
							reset(div_234);
							template_effect(($0) => {
								set_class(span_80, 1, `user-data currency tabular-nums ${get(budget).activity === 0 ? "zero" : get(budget).activity < 0 ? "zero" : ""} font-medium`);
								set_text(text_119, `${get(budget).activity < 0 ? "-" : ""}$`);
								set_text(text_120, $0);
							}, [() => formatCurrency(Math.abs(get(budget).activity))]);
							delegated("click", button_86, (e) => {
								e.stopPropagation();
								openTransactionModal(get(row).category.category_id, get(row).category.name, mStr, get(budget).activity, false, e.currentTarget);
							});
							append($$anchor, div_234);
						};
						var alternate_20 = ($$anchor) => {
							append($$anchor, root_131());
						};
						if_block(node_111, ($$render) => {
							if (get(hasTransactions)) $$render(consequent_88);
							else $$render(alternate_20, -1);
						});
						reset(td_16);
						var td_17 = sibling(td_16, 2);
						var node_112 = child(td_17);
						var consequent_89 = ($$anchor) => {
							append($$anchor, root_132());
						};
						if_block(node_112, ($$render) => {
							if (get(hasSchedAvailable)) $$render(consequent_89);
						});
						var div_236 = sibling(node_112, 2);
						var button_87 = child(div_236);
						var node_113 = child(button_87);
						var consequent_92 = ($$anchor) => {
							const totalGoal = /* @__PURE__ */ user_derived(() => get(row).category.goal_target ?? 0);
							const numerator = /* @__PURE__ */ user_derived(() => get(tStatus).goal_type === "MF" ? get(budget).budgeted : get(tStatus).goal_type === "NEED" ? Math.max(0, get(budget).balance - get(budget).activity) : get(budget).balance);
							const progressPercent = /* @__PURE__ */ user_derived(() => get(totalGoal) > 0 ? get(numerator) / get(totalGoal) * 100 : 0);
							const isCompleted = /* @__PURE__ */ user_derived(() => get(progressPercent) >= 99.99);
							const isSnoozed = /* @__PURE__ */ user_derived(() => !!get(budget)?.goal_snoozed_at);
							var fragment_45 = comment();
							var node_114 = first_child(fragment_45);
							var consequent_90 = ($$anchor) => {
								var svg_9 = root_134();
								var defs_2 = child(svg_9);
								var clipPath_2 = child(defs_2);
								reset(defs_2);
								var circle_2 = sibling(defs_2, 2);
								reset(svg_9);
								template_effect(() => {
									set_attribute(clipPath_2, "id", `clip-${get(row).category.category_id ?? ""}-${mStr ?? ""}`);
									set_attribute(circle_2, "clip-path", `url(#clip-${get(row).category.category_id ?? ""}-${mStr ?? ""})`);
								});
								append($$anchor, svg_9);
							};
							var consequent_91 = ($$anchor) => {
								append($$anchor, root_135());
							};
							var alternate_21 = ($$anchor) => {
								var svg_11 = root_136();
								var defs_3 = child(svg_11);
								var clipPath_3 = child(defs_3);
								var path_1 = child(clipPath_3);
								reset(clipPath_3);
								reset(defs_3);
								var circle_3 = sibling(defs_3, 2);
								reset(svg_11);
								template_effect(($0) => {
									set_attribute(clipPath_3, "id", `clip-${get(row).category.category_id ?? ""}-${mStr ?? ""}`);
									set_attribute(path_1, "d", $0);
									set_attribute(circle_3, "clip-path", `url(#clip-${get(row).category.category_id ?? ""}-${mStr ?? ""})`);
								}, [() => getProgressPiePath(get(progressPercent))]);
								append($$anchor, svg_11);
							};
							if_block(node_114, ($$render) => {
								if (get(isCompleted)) $$render(consequent_90);
								else if (get(isSnoozed)) $$render(consequent_91, 1);
								else $$render(alternate_21, -1);
							});
							append($$anchor, fragment_45);
						};
						if_block(node_113, ($$render) => {
							if (get(tStatus) !== null) $$render(consequent_92);
						});
						var span_82 = sibling(node_113, 2);
						var text_121 = child(span_82);
						reset(span_82);
						reset(button_87);
						reset(div_236);
						reset(td_17);
						var td_18 = sibling(td_17, 2);
						template_effect(($0, $1, $2, $3, $4) => {
							set_class(td_16, 1, `border-standard-b relative px-1.5 py-1.5 text-right align-middle ${$0 ?? ""} ${get(hoverClass) ?? ""} cursor-pointer transition-colors duration-150`);
							set_attribute(td_16, "title", get(hasSchedActivity) ? "Includes scheduled transactions (planning)" : "");
							set_class(td_17, 1, `border-standard-b border-standard-r relative px-1.5 py-1.5 text-right align-middle ${$1 ?? ""} ${get(hoverClass) ?? ""} cursor-pointer transition-colors duration-150`);
							set_attribute(td_17, "title", get(hasSchedAvailable) ? "Includes scheduled transactions (planning)" : "");
							set_class(button_87, 1, `ynab-new-budget-available-number user-data max-w-fit tabular-nums transition duration-150 select-none ${$2 ?? ""} flex cursor-pointer items-center gap-1 font-semibold`);
							set_attribute(button_87, "title", $3);
							set_text(text_121, `${get(budget).balance < 0 ? "-" : ""}$${$4 ?? ""}`);
							set_class(td_18, 1, `overflow-hidden border-slate-800 bg-slate-950/15 align-middle ${get(isInspectorVisible) ? "border-r-4 border-r-slate-800" : ""}`);
						}, [
							() => get(selectedMonth) === mStr && get(selectedCategoryIds).has(get(row).category.category_id) ? "bg-indigo-550/[0.04]" : get(bgClass),
							() => get(selectedMonth) === mStr && get(selectedCategoryIds).has(get(row).category.category_id) ? "bg-indigo-550/[0.04]" : get(bgClass),
							() => getAvailablePillClass(get(budget).balance, get(tStatus), !!get(budget)?.goal_snoozed_at),
							() => getAvailableTooltipText(get(row).category, get(budget), get(tStatus), mStr),
							() => formatCurrency(Math.abs(get(budget).balance))
						]);
						delegated("click", td_16, () => handleSelectCellRowClick(get(row).category.category_id, mStr));
						delegated("click", td_17, () => handleSelectCellRowClick(get(row).category.category_id, mStr));
						delegated("click", button_87, (e) => {
							e.stopPropagation();
							openMoveMoneyModal(get(row).category.category_id, get(row).category.name, mStr, get(budget).balance, e.currentTarget);
						});
						append($$anchor, fragment_42);
					});
					reset(tr_6);
					template_effect(() => {
						set_class(td_15, 1, `sticky left-0 z-[30] px-4 py-1.5 pl-8 ${get(isRowSelected) ? "bg-ynab-sticky-cat-selected font-bold text-indigo-400 group-hover:bg-ynab-sticky-cat-selected-hover" : "bg-ynab-sticky-cat text-[color:var(--labelPrimary)] group-hover:bg-ynab-sticky-cat-hover"} sticky-border-r-b cursor-pointer text-sm font-normal transition-colors duration-150`);
						set_attribute(td_15, "title", get(row).category.name);
						set_attribute(button_85, "title", get(row).category.name);
						set_text(text_118, get(row).category.name);
					});
					delegated("click", td_15, () => handleSelectCellRowClick(get(row).category.category_id, get(anchorMonthStr)));
					delegated("click", button_85, (e) => {
						e.stopPropagation();
						openEditCategoryModal(get(row).category.category_id, get(row).category.name, e.currentTarget, false, !!get(row).category.hidden);
					});
					append($$anchor, tr_6);
				});
				append($$anchor, fragment_41);
			};
			if_block(node_105, ($$render) => {
				if (get(group).group.group_id === "hidden_group_virtual" && get(isHiddenGroupLoading)) $$render(consequent_85);
				else $$render(alternate_22, -1);
			});
			append($$anchor, fragment_40);
		};
		var d_6 = /* @__PURE__ */ user_derived(() => !isGroupCollapsed(get(group).group.group_id));
		if_block(node_104, ($$render) => {
			if (get(d_6)) $$render(consequent_93);
		});
		template_effect(() => {
			set_class(tr_4, 1, `group is-master-category transition-colors duration-150 ${get(group).group.group_id === "hidden_group_virtual" && get(isHiddenGroupLoading) ? "animate-pulse" : ""}`);
			set_attribute(td_9, "title", get(group).group.name);
			set_attribute(button_79, "title", get(group).group.name);
			set_text(text_112, get(group).group.name);
		});
		delegated("click", td_9, () => handleSelectGroupInspector(get(group).group.group_id, get(anchorMonthStr) || currentMonthStr));
		delegated("click", button_79, (e) => {
			if (get(group).group.group_id !== "hidden_group_virtual") {
				e.stopPropagation();
				openEditCategoryModal(get(group).group.group_id, get(group).group.name, e.currentTarget, true, !!get(group).group.hidden);
			}
		});
		append($$anchor, fragment_33);
	});
	reset(tbody_1);
	reset(table);
	reset(div_22);
	reset(div_21);
	bind_this(div_21, ($$value) => set(tableScrollContainer, $$value), () => get(tableScrollContainer));
	var div_237 = sibling(div_21, 2);
	reset(div_20);
	reset(div);
	var node_115 = sibling(div, 2);
	var consequent_97 = ($$anchor) => {
		var div_238 = root_137();
		var node_116 = child(div_238);
		var consequent_94 = ($$anchor) => {
			var div_239 = root_138();
			var div_240 = child(div_239);
			Triangle_alert(child(div_240), { class: "h-8 w-8 text-rose-400" });
			reset(div_240);
			var div_241 = sibling(div_240, 2);
			var h1_3 = child(div_241);
			var p_4 = sibling(h1_3, 2);
			var text_122 = child(p_4, true);
			reset(p_4);
			reset(div_241);
			var button_88 = sibling(div_241, 2);
			reset(div_239);
			template_effect(() => {
				set_class(div_239, 1, `relative flex max-w-md flex-col items-center gap-6 rounded-3xl border p-8 text-center backdrop-blur-xl transition-colors duration-300
				${get(targetThemeColor) === "light" ? "border-slate-200/80 bg-white shadow-lg" : "border-rose-500/20 bg-[#111827] shadow-2xl"}`);
				set_class(h1_3, 1, `font-sans text-lg font-extrabold tracking-tight transition-colors duration-300
						${get(targetThemeColor) === "light" ? "text-slate-900" : "text-white"}`);
				set_class(p_4, 1, `font-sans text-sm leading-relaxed transition-colors duration-300
						${get(targetThemeColor) === "light" ? "text-slate-600" : "text-slate-400"}`);
				set_text(text_122, get(emberSyncError) || emberSync.errorMessage);
			});
			delegated("click", button_88, () => {
				emberSync.requestBudget();
				set(isInitialLoading, true);
			});
			append($$anchor, div_239);
		};
		var alternate_25 = ($$anchor) => {
			var div_242 = root_139();
			var div_243 = child(div_242);
			var svg_12 = child(div_243);
			var circle_4 = child(svg_12);
			reset(svg_12);
			var svg_13 = sibling(svg_12, 4);
			var rect_1 = child(svg_13);
			var rect_2 = sibling(rect_1);
			var rect_3 = sibling(rect_2);
			var rect_4 = sibling(rect_3);
			next(2);
			reset(svg_13);
			reset(div_243);
			var div_244 = sibling(div_243, 2);
			var h1_4 = child(div_244);
			var p_5 = sibling(h1_4, 2);
			var node_118 = child(p_5);
			var consequent_96 = ($$anchor) => {
				var fragment_46 = comment();
				var node_119 = first_child(fragment_46);
				var consequent_95 = ($$anchor) => {
					append($$anchor, text("Connecting to YNAB and preparing active budget..."));
				};
				var alternate_23 = ($$anchor) => {
					append($$anchor, text("Synchronizing budget history and transaction calculations..."));
				};
				if_block(node_119, ($$render) => {
					if (get(emberSyncStatus) === "loading") $$render(consequent_95);
					else $$render(alternate_23, -1);
				});
				append($$anchor, fragment_46);
			};
			var alternate_24 = ($$anchor) => {
				append($$anchor, text("Reading local Dexie IndexedDB cache..."));
			};
			if_block(node_118, ($$render) => {
				if (budgetRepository.isEmberSyncMode) $$render(consequent_96);
				else $$render(alternate_24, -1);
			});
			reset(p_5);
			reset(div_244);
			reset(div_242);
			template_effect(() => {
				set_attribute(circle_4, "stroke", get(targetThemeColor) === "light" ? "#1e293b" : "#ffffff");
				set_attribute(circle_4, "opacity", get(targetThemeColor) === "light" ? "0.12" : "0.18");
				set_attribute(rect_1, "fill", get(targetThemeColor) === "light" ? "#1e293b" : "#ffffff");
				set_attribute(rect_2, "fill", get(targetThemeColor) === "light" ? "#1e293b" : "#ffffff");
				set_attribute(rect_3, "fill", get(targetThemeColor) === "light" ? "#1e293b" : "#ffffff");
				set_attribute(rect_4, "fill", get(targetThemeColor) === "light" ? "#1e293b" : "#ffffff");
				set_class(h1_4, 1, `animate-pulse font-sans text-base font-semibold tracking-wide transition-colors duration-300
						${get(targetThemeColor) === "light" ? "text-slate-800" : "text-slate-100"}`);
				set_class(p_5, 1, `font-sans text-xs font-medium transition-colors duration-300
						${get(targetThemeColor) === "light" ? "text-slate-500" : "text-slate-400"}`);
			});
			append($$anchor, div_242);
		};
		if_block(node_116, ($$render) => {
			if (budgetRepository.isEmberSyncMode && get(emberSyncStatus) === "error") $$render(consequent_94);
			else $$render(alternate_25, -1);
		});
		reset(div_238);
		template_effect(() => set_class(div_238, 1, `fixed inset-0 z-[9999] flex flex-col items-center justify-center transition-colors duration-300 select-none
			${get(targetThemeColor) === "light" ? "bg-[#f4f5f7]" : "bg-[#0c0d14]"}`));
		transition(3, div_238, () => fade, () => ({ duration: 300 }));
		append($$anchor, div_238);
	};
	if_block(node_115, ($$render) => {
		if (get(isInitialLoading)) $$render(consequent_97);
	});
	var node_120 = sibling(node_115, 2);
	var consequent_101 = ($$anchor) => {
		var div_245 = root_144();
		var div_246 = child(div_245);
		var div_247 = child(div_246);
		var div_248 = sibling(child(div_247), 2);
		var text_126 = child(div_248);
		reset(div_248);
		var node_121 = sibling(div_248, 2);
		var consequent_98 = ($$anchor) => {
			var div_249 = root_145();
			Refresh_cw(child(div_249), { class: "mb-3 h-8 w-8 animate-spin text-[color:var(--labelSecondary)]" });
			next(2);
			reset(div_249);
			append($$anchor, div_249);
		};
		var consequent_99 = ($$anchor) => {
			var div_250 = root_146();
			Circle_check_big(child(div_250), { class: "mb-2 h-10 w-10 opacity-30" });
			next(2);
			reset(div_250);
			append($$anchor, div_250);
		};
		var alternate_26 = ($$anchor) => {
			var div_251 = root_147();
			var table_2 = child(div_251);
			var tbody_2 = sibling(child(table_2), 2);
			each(tbody_2, 21, () => get(modalTransactions), index, ($$anchor, tx) => {
				var tr_7 = root_148();
				var td_19 = child(tr_7);
				var text_127 = child(td_19, true);
				reset(td_19);
				var td_20 = sibling(td_19);
				var text_128 = child(td_20, true);
				reset(td_20);
				var td_21 = sibling(td_20);
				var text_129 = child(td_21, true);
				reset(td_21);
				var td_22 = sibling(td_21);
				var text_130 = child(td_22, true);
				reset(td_22);
				var td_23 = sibling(td_22);
				var text_131 = child(td_23, true);
				var text_132 = sibling(text_131, 2, true);
				reset(td_23);
				reset(tr_7);
				template_effect(($0, $1, $2, $3, $4) => {
					set_class(tr_7, 1, `budget-activity ynab-table-row ${get(tx).id ? "cursor-pointer" : ""} ${get(tx).isScheduled ? "italic opacity-60" : ""}`);
					set_attribute(tr_7, "title", get(tx).id ? "Click to view in YNAB register" : "");
					set_attribute(td_19, "title", get(tx).accountName);
					set_text(text_127, get(tx).accountName);
					set_text(text_128, $0);
					set_attribute(td_21, "title", $1);
					set_text(text_129, $2);
					set_attribute(td_22, "title", get(tx).memo);
					set_text(text_130, get(tx).memo);
					set_class(td_23, 1, `ynab-table-col user-data amount-column ${get(tx).amount < 0 ? "negative" : get(tx).amount > 0 ? "positive" : ""}`);
					set_attribute(td_23, "title", `${get(tx).amount < 0 ? "-" : ""}$${$3 ?? ""}`);
					set_text(text_131, get(tx).amount < 0 ? "-" : "");
					set_text(text_132, $4);
				}, [
					() => formatDateDisplay(get(tx).date),
					() => cleanPayeeName(get(tx).payee),
					() => cleanPayeeName(get(tx).payee),
					() => formatCurrency(Math.abs(get(tx).amount)),
					() => formatCurrency(Math.abs(get(tx).amount))
				]);
				delegated("click", tr_7, () => onTransactionClick(get(tx)));
				append($$anchor, tr_7);
			});
			reset(tbody_2);
			reset(table_2);
			reset(div_251);
			append($$anchor, div_251);
		};
		if_block(node_121, ($$render) => {
			if (get(isLoadingTransactions)) $$render(consequent_98);
			else if (get(modalTransactions).length === 0) $$render(consequent_99, 1);
			else $$render(alternate_26, -1);
		});
		var div_252 = sibling(node_121, 2);
		var button_89 = child(div_252);
		reset(div_252);
		reset(div_247);
		var node_124 = sibling(div_247, 2);
		var consequent_100 = ($$anchor) => {
			var svg_14 = root_149();
			template_effect(() => set_style(svg_14, `left: ${get(position).arrowLeft ?? ""}px; height: 0.9375rem; width: 1.875rem; bottom: calc(100% - 1px); top: auto;`));
			append($$anchor, svg_14);
		};
		var alternate_27 = ($$anchor) => {
			var svg_15 = root_150();
			template_effect(() => set_style(svg_15, `left: ${get(position).arrowLeft ?? ""}px; height: 0.9375rem; width: 1.875rem; top: calc(100% - 1px); bottom: auto;`));
			append($$anchor, svg_15);
		};
		if_block(node_124, ($$render) => {
			if (get(position).arrowPosition === "top") $$render(consequent_100);
			else $$render(alternate_27, -1);
		});
		reset(div_246);
		reset(div_245);
		template_effect(($0) => {
			set_style(div_246, `top: ${get(position).top ?? ""}px; left: ${get(position).left ?? ""}px; width: 520px;`);
			set_text(text_126, `${get(selectedCategoryName) ?? ""} • ${$0 ?? ""}`);
		}, [() => formatMonthHeader(get(selectedTxMonth))]);
		delegated("click", div_245, () => set(showTxModal, false));
		delegated("click", div_246, (e) => e.stopPropagation());
		delegated("keydown", div_246, (e) => e.stopPropagation());
		event("wheel", div_246, handleModalTableWheel);
		delegated("click", button_89, () => set(showTxModal, false));
		bind_element_size(div_246, "clientHeight", ($$value) => set(modalHeight, $$value));
		append($$anchor, div_245);
	};
	if_block(node_120, ($$render) => {
		if (get(showTxModal)) $$render(consequent_101);
	});
	var node_125 = sibling(node_120, 2);
	var consequent_102 = ($$anchor) => {
		var div_253 = root_151();
		var div_254 = child(div_253);
		var div_255 = child(div_254);
		next(2);
		reset(div_254);
		var div_256 = sibling(div_254, 2);
		reset(div_253);
		template_effect(() => {
			set_style(div_253, `background-color: ${get(targetThemeColor) === "dark" ? "#080b12" : "#ffffff"};`);
			set_style(div_255, `border-color: ${get(targetThemeColor) === "dark" ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.08)"};`);
			set_style(div_256, `color: ${get(targetThemeColor) === "dark" ? "#e2e8f0" : "#1e293b"};`);
		});
		transition(3, div_253, () => fade, () => ({ duration: 150 }));
		append($$anchor, div_253);
	};
	if_block(node_125, ($$render) => {
		if (get(isChangingTheme)) $$render(consequent_102);
	});
	var node_126 = sibling(node_125, 2);
	var consequent_103 = ($$anchor) => {
		var div_257 = root_152();
		var div_258 = child(div_257);
		var div_259 = child(div_258);
		var span_83 = child(div_259);
		Settings(child(span_83), { class: "h-5 w-5" });
		next(2);
		reset(span_83);
		var button_90 = sibling(span_83, 2);
		X(child(button_90), { class: "h-4 w-4" });
		reset(button_90);
		reset(div_259);
		var div_260 = sibling(div_259, 2);
		var div_261 = sibling(child(div_260), 2);
		var label = child(div_261);
		var input_8 = child(label);
		remove_input_defaults(input_8);
		next(2);
		reset(label);
		var label_1 = sibling(label, 2);
		var input_9 = child(label_1);
		remove_input_defaults(input_9);
		next(2);
		reset(label_1);
		var label_2 = sibling(label_1, 2);
		var input_10 = child(label_2);
		remove_input_defaults(input_10);
		next(2);
		reset(label_2);
		reset(div_261);
		reset(div_260);
		var div_262 = sibling(div_260, 2);
		var div_263 = sibling(child(div_262), 2);
		var label_3 = sibling(child(div_263), 2);
		var input_11 = child(label_3);
		remove_input_defaults(input_11);
		next(2);
		reset(label_3);
		reset(div_263);
		var div_264 = sibling(div_263, 2);
		var select_10 = sibling(child(div_264), 2);
		var option_29 = child(select_10);
		option_29.value = option_29.__value = 1;
		var option_30 = sibling(option_29);
		option_30.value = option_30.__value = 2;
		var option_31 = sibling(option_30);
		option_31.value = option_31.__value = 3;
		var option_32 = sibling(option_31);
		option_32.value = option_32.__value = 6;
		var option_33 = sibling(option_32);
		option_33.value = option_33.__value = 12;
		var option_34 = sibling(option_33);
		option_34.value = option_34.__value = 0;
		reset(select_10);
		var select_10_value;
		init_select(select_10);
		reset(div_264);
		reset(div_262);
		var div_265 = sibling(div_262, 2);
		var a_3 = child(div_265);
		Circle_question_mark(child(a_3), { class: "h-3.5 w-3.5" });
		next(2);
		reset(a_3);
		reset(div_265);
		next(2);
		reset(div_258);
		reset(div_257);
		template_effect(() => {
			set_checked(input_8, settingsService.rtaDisplay === "both");
			set_checked(input_9, settingsService.rtaDisplay === "rta-only");
			set_checked(input_10, settingsService.rtaDisplay === "rollover-only");
			set_checked(input_11, settingsService.enableScheduledInActivity);
			if (select_10_value !== (select_10_value = settingsService.scheduledProjectionMonths)) select_10.value = (select_10.__value = settingsService.scheduledProjectionMonths) ?? "", select_option(select_10, settingsService.scheduledProjectionMonths);
		});
		delegated("click", div_257, () => set(showSettingsModal, false));
		delegated("click", div_258, (e) => e.stopPropagation());
		delegated("click", button_90, () => set(showSettingsModal, false));
		delegated("change", input_8, () => settingsService.saveSetting("rtaDisplay", "both"));
		delegated("change", input_9, () => settingsService.saveSetting("rtaDisplay", "rta-only"));
		delegated("change", input_10, () => settingsService.saveSetting("rtaDisplay", "rollover-only"));
		delegated("change", input_11, (e) => settingsService.saveSetting("enableScheduledInActivity", e.currentTarget.checked));
		delegated("change", select_10, async (e) => {
			await settingsService.saveSetting("scheduledProjectionMonths", Number(e.currentTarget.value));
			budgetRepository.refreshAllFromDB();
		});
		append($$anchor, div_257);
	};
	if_block(node_126, ($$render) => {
		if (get(showSettingsModal)) $$render(consequent_103);
	});
	var node_130 = sibling(node_126, 2);
	var consequent_104 = ($$anchor) => {
		RecentMovesModal($$anchor, {
			get sessionStartTime() {
				return sessionStartTime;
			},
			onClose: () => set(showRecentMovesModal, false),
			onSelectCategory: (categoryId, monthStr) => {
				set(selectedCategoryIds, new Set([categoryId]), true);
				set(selectedMonth, monthStr, true);
				const cat = get(categories).find((c) => c.category_id === categoryId);
				const groupId = cat?.group_id || cat?.category_group_id || cat?.master_category_id;
				if (groupId && collapsedGroups[groupId]) collapsedGroups[groupId] = false;
				if (get(allMonths).includes(monthStr)) {
					set(anchorMonthStr, monthStr, true);
					scrollToMonth(monthStr, "smooth");
				}
				let attempts = 0;
				const scrollInterval = setInterval(() => {
					const rowEl = document.querySelector(`[data-category-id="${categoryId}"]`)?.closest("tr");
					if (rowEl && get(tableScrollContainer)) {
						clearInterval(scrollInterval);
						const container = get(tableScrollContainer);
						const containerRect = container.getBoundingClientRect();
						const rowRect = rowEl.getBoundingClientRect();
						const relativeOffset = rowRect.top - containerRect.top;
						const targetScrollTop = container.scrollTop + relativeOffset - container.clientHeight / 2 + rowRect.height / 2;
						container.scrollTo({
							top: targetScrollTop,
							behavior: "smooth"
						});
					}
					attempts++;
					if (attempts > 15) clearInterval(scrollInterval);
				}, 50);
			}
		});
	};
	if_block(node_130, ($$render) => {
		if (get(showRecentMovesModal)) $$render(consequent_104);
	});
	var node_131 = sibling(node_130, 2);
	var consequent_105 = ($$anchor) => {
		{
			let $0 = /* @__PURE__ */ user_derived(() => get(rtaBreakdowns)[get(moveMoneyMonth)]?.total ?? 0);
			MoveMoneyModal($$anchor, {
				get sourceCategoryId() {
					return get(moveMoneySourceCatId);
				},
				get sourceCategoryName() {
					return get(moveMoneySourceCatName);
				},
				get sourceMonth() {
					return get(moveMoneyMonth);
				},
				get sourceAvailable() {
					return get(moveMoneySourceAvailable);
				},
				get targetRect() {
					return get(moveMoneyTargetRect);
				},
				get categories() {
					return get(categories);
				},
				get groups() {
					return get(groups);
				},
				get budgetLookupMap() {
					return get(budgetLookupMap);
				},
				get rtaAmount() {
					return get($0);
				},
				onClose: () => set(showMoveMoneyModal, false)
			});
		}
	};
	if_block(node_131, ($$render) => {
		if (get(showMoveMoneyModal)) $$render(consequent_105);
	});
	var node_132 = sibling(node_131, 2);
	var consequent_106 = ($$anchor) => {
		EditCategoryModal($$anchor, {
			get categoryId() {
				return get(editCategoryId);
			},
			get categoryName() {
				return get(editCategoryName);
			},
			get targetRect() {
				return get(editCategoryTargetRect);
			},
			get isGroup() {
				return get(editCategoryIsGroup);
			},
			get isHidden() {
				return get(editCategoryIsHidden);
			},
			onClose: () => set(showEditCategoryModal, false),
			onRenamed: (catId, newName) => {
				if (get(selectedCategoryName) === get(editCategoryName)) set(selectedCategoryName, newName, true);
			},
			onDeleted: (catId) => {
				if (get(selectedCategoryIds).has(catId)) {
					get(selectedCategoryIds).delete(catId);
					set(selectedCategoryIds, new Set(get(selectedCategoryIds)), true);
				}
				if (get(selectedCategoryName) === get(editCategoryName)) set(selectedCategoryName, "");
			}
		});
	};
	if_block(node_132, ($$render) => {
		if (get(showEditCategoryModal)) $$render(consequent_106);
	});
	var node_133 = sibling(node_132, 2);
	var consequent_107 = ($$anchor) => {
		AddCategoryModal($$anchor, {
			get groupId() {
				return get(addCategoryGroupId);
			},
			get groupName() {
				return get(addCategoryGroupName);
			},
			get targetRect() {
				return get(addCategoryTargetRect);
			},
			onClose: () => set(showAddCategoryModal, false),
			onCreated: (newCat) => {
				if (isGroupCollapsed(newCat.group_id)) toggleGroupCollapse(newCat.group_id);
			}
		});
	};
	if_block(node_133, ($$render) => {
		if (get(showAddCategoryModal)) $$render(consequent_107);
	});
	template_effect(($0) => {
		set_class(div, 1, `ynab-advanced-plan-root absolute inset-0 overflow-hidden bg-ynab-bg-cards-container font-sans text-slate-100 ${get(isEditingNote) ? "is-editing-note" : ""}`);
		set_text(text$1, `${$0 ?? ""} `);
		set_style(button_6, get(anchorMonthStr) === currentMonthStr ? "visibility: hidden; pointer-events: none;" : "");
		button_7.disabled = !get(canUndo);
		button_8.disabled = !get(canRedo);
		set_style(div_22, `padding-left: ${get(leftSpacerWidth) ?? ""}px; padding-right: ${get(rightSpacerWidth) ?? ""}px; width: fit-content;`);
		set_style(table, `min-width: ${get(visibleMonths).length * $animatedMonthWidth() + get(categoryColumnWidth) + (get(inspectorMonth) ? get(activeInspectorWidth) : 0)}px;`);
		set_style(col, `width: ${get(categoryColumnWidth) ?? ""}px;`);
		set_class(thead, 1, `${get(activeRtaPopupMonth) !== null || get(activeAssignModalMonth) !== null || get(activeNoteModalMonth) !== null ? "relative z-[60]" : ""} bg-ynab-sticky-cat`);
		set_style(th, `width: ${get(categoryColumnWidth) ?? ""}px; min-width: ${get(categoryColumnWidth) ?? ""}px; max-width: ${get(categoryColumnWidth) ?? ""}px;`);
		set_style(div_237, `left: ${get(categoryColumnWidth) - 5}px;`);
	}, [() => get(anchorMonthStr) ? formatMonthHeader(get(anchorMonthStr)) : "Select Month"]);
	delegated("keydown", div, (e) => {
		const target = e.target;
		if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA") && e.key !== "Escape") e.stopPropagation();
	});
	delegated("keyup", div, (e) => {
		const target = e.target;
		if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA") && e.key !== "Escape") e.stopPropagation();
	});
	event("keypress", div, (e) => {
		const target = e.target;
		if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA") && e.key !== "Escape") e.stopPropagation();
	});
	delegated("click", button, () => stepMonth(-1));
	delegated("click", button_1, toggleMonthPicker);
	delegated("click", button_2, () => stepMonth(1));
	delegated("click", button_6, jumpToCurrentMonth);
	delegated("mousedown", div_15, handleScrubberStart);
	event("mouseenter", div_15, () => set(isHoveringSlider, true));
	event("mouseleave", div_15, () => {
		set(isHoveringSlider, false);
		set(hoveredMonthVal, null);
	});
	delegated("mousemove", div_15, handleSliderMouseMove);
	delegated("click", button_7, undo);
	delegated("click", button_8, redo);
	delegated("click", button_9, triggerRecentMoves);
	delegated("click", button_10, () => set(showSettingsModal, true));
	event("scroll", div_21, handleTableScroll);
	event("scrollend", div_21, handleScrollEnd);
	delegated("mousedown", div_21, handleManualScrollStart);
	delegated("touchstart", div_21, handleManualScrollStart, void 0, true);
	event("wheel", div_21, handleManualScrollStart);
	bind_value(input_2, () => get(searchQuery), ($$value) => set(searchQuery, $$value));
	bind_element_size(tr, "clientHeight", ($$value) => set(monthHeaderRowHeight, $$value));
	bind_element_size(thead, "clientHeight", ($$value) => set(tableHeaderHeight, $$value));
	bind_element_size(div_21, "clientHeight", ($$value) => set(tableWrapperHeight, $$value));
	bind_element_size(div_21, "clientWidth", ($$value) => set(tableWrapperWidth, $$value));
	delegated("mousedown", div_237, handleCategoryResizeStart);
	delegated("touchstart", div_237, handleCategoryResizeTouchStart, void 0, true);
	delegated("dblclick", div_237, () => set(categoryColumnWidth, 260));
	append($$anchor, fragment);
	pop();
	$$cleanup();
}
delegate([
	"keydown",
	"keyup",
	"click",
	"mousedown",
	"mousemove",
	"input",
	"touchstart",
	"mouseup",
	"dblclick",
	"change"
]);
//#endregion
//#region src/extension/ExtensionApp.svelte
var root = /* @__PURE__ */ from_html(`<div class="ynab-advanced-plan-root" style="
		width: 100%;
		height: 100%;
		background-color: var(--backgroundPrimary, #fff);
		color: var(--labelPrimary, #191818);
		font-family: 'Figtree', system-ui, sans-serif;
		font-size: 14px;
		overflow: hidden;
		display: flex;
		flex-direction: column;
		position: relative;
	"><!></div>`);
function ExtensionApp($$anchor, $$props) {
	push($$props, true);
	setEmberSyncMode(true);
	onMount(() => {
		const STYLE_ID = "ynab-advanced-plan-navlink-styles";
		if (!document.getElementById(STYLE_ID)) {
			const style = document.createElement("style");
			style.id = STYLE_ID;
			style.textContent = `
				/* Multi-Month navlink — inherits all .navlink layout rules from YNAB CSS */
				.navlink-advanced-plan a {
					cursor: pointer;
				}
				/* Ensure our container fills the content area properly */
				#ynab-advanced-plan-container {
					background-color: var(--backgroundPrimary, #fff);
					font-family: 'Figtree', system-ui, sans-serif;
					overflow: hidden;
				}
			`;
			document.head.appendChild(style);
		}
	});
	var div = root();
	_page(child(div), {});
	reset(div);
	append($$anchor, div);
	pop();
}
//#endregion
//#region src/extension/content.ts
var _CONTENT_GUARD = "__ynab_ap_content_loaded__";
if (window[_CONTENT_GUARD]) throw new Error("[Advanced Plan] Duplicate content script instance — aborting safely.");
window[_CONTENT_GUARD] = true;
var NAMESPACE = "YNAB_EXT_DELTA_SYNC";
var CONTAINER_ID = "ynab-advanced-plan-container";
var NAV_ID = "ynab-advanced-plan-nav";
var NAVLINK_CLASS = "navlink-advanced-plan";
var NATIVE_NAVLINK_CLASSES = [
	"navlink-budget",
	"navlink-reports",
	"navlink-accounts"
];
var YNAB_CONTENT_SELECTOR = ".ynab-u.content";
var hasEditsInSession = false;
var fallbackReloadTimeout = null;
var originalUrlPath = "";
var initialUrlHadHash = window.location.hash.includes("advanced");
if (initialUrlHadHash) window.history.replaceState(null, "", window.location.pathname + window.location.search);
function updateHash(active, targetHref) {
	const hasHash = window.location.hash.includes("advanced");
	if (active) {
		const url = new URL(window.location.href);
		if (targetHref) url.pathname = new URL(targetHref, window.location.origin).pathname;
		url.hash = "advanced";
		if (window.location.pathname + window.location.hash !== url.pathname + url.hash) window.history.replaceState(null, "", url.toString());
	} else if (!active && hasHash) {
		const url = new URL(window.location.href);
		url.hash = "";
		window.history.replaceState(null, "", url.toString());
	}
}
function injectPageScript() {
	if (document.getElementById("ynab-mm-page-script")) return;
	const script = document.createElement("script");
	script.id = "ynab-mm-page-script";
	script.src = chrome.runtime.getURL("page_script.js");
	script.type = "module";
	script.onload = () => script.remove();
	(document.head || document.documentElement).appendChild(script);
}
injectPageScript();
function injectExtensionCSS() {
	if (document.getElementById("ynab-mm-styles")) return;
	const link = document.createElement("link");
	link.id = "ynab-mm-styles";
	link.rel = "stylesheet";
	link.href = chrome.runtime.getURL("content.css") + "?v=" + Date.now();
	document.head.appendChild(link);
}
function injectNavLink() {
	if (document.getElementById(NAV_ID)) return;
	const budgetLink = document.querySelector(".navlink-budget");
	if (!budgetLink) return;
	const li = document.createElement("li");
	li.id = NAV_ID;
	li.className = `navlink ${NAVLINK_CLASS}`;
	const a = document.createElement("a");
	a.innerHTML = `
		<svg class="ynab-new-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
			<rect x="7" y="5" width="8" height="2" rx="1" fill="currentColor" opacity="0.4" />
			<rect x="3" y="10" width="5" height="2" rx="1" fill="currentColor" opacity="0.4" />
			<rect x="10" y="10" width="3" height="2" rx="1" fill="currentColor" opacity="0.4" />
			<rect x="5" y="15" width="8" height="2" rx="1" fill="currentColor" opacity="0.4" />
			<path d="M 5,17 C 8,17 11,15 13,11 L 18,4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
			<path d="M 14,4 H 18 V 8" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
		</svg>
		<div class="navlink-label">Advanced Plan</div>
	`;
	li.appendChild(a);
	li.addEventListener("click", activateMultiMonth);
	if (budgetLink.nextSibling) budgetLink.parentNode?.insertBefore(li, budgetLink.nextSibling);
	else budgetLink.parentNode?.appendChild(li);
	console.log(`[${getTimestamp()}] [Advanced Plan] Nav link injected.`);
}
function injectContentContainer() {
	if (document.getElementById(CONTAINER_ID)) return;
	const contentArea = document.querySelector(YNAB_CONTENT_SELECTOR);
	if (!contentArea) return;
	if (getComputedStyle(contentArea).position === "static") contentArea.style.position = "relative";
	const div = document.createElement("div");
	div.id = CONTAINER_ID;
	div.style.cssText = "visibility:hidden;position:absolute;top:0;left:0;right:0;bottom:0;overflow:hidden;pointer-events:none;z-index:-1000;";
	contentArea.appendChild(div);
	mount(ExtensionApp, { target: div });
	console.log(`[${getTimestamp()}] [Advanced Plan] Content container injected and Svelte app mounted.`);
}
function handleNativeNavClick(e) {
	NATIVE_NAVLINK_CLASSES.forEach((cls) => {
		document.querySelector(`.${cls}`)?.removeEventListener("click", handleNativeNavClick, { capture: true });
	});
	document.querySelectorAll(".nav-account-row").forEach((el) => {
		el.removeEventListener("click", handleNativeNavClick, { capture: true });
	});
	const target = e.currentTarget;
	if (target && target.classList.contains("navlink-budget")) {
		e.preventDefault();
		e.stopPropagation();
		deactivateMultiMonth(true);
	} else {
		const isAccountRow = target?.classList.contains("nav-account-row") ?? false;
		const accountHref = isAccountRow ? target.getAttribute("href") : null;
		if (isAccountRow && accountHref) {
			e.preventDefault();
			e.stopPropagation();
		}
		deactivateMultiMonth(false);
		if (accountHref) {
			window.history.pushState(null, "", accountHref);
			window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
		}
	}
}
function activateMultiMonth() {
	const contentArea = document.querySelector(YNAB_CONTENT_SELECTOR);
	if (!contentArea) return;
	const nativeContent = contentArea.children[0];
	if (nativeContent && nativeContent.id !== CONTAINER_ID) nativeContent.style.display = "none";
	const container = document.getElementById(CONTAINER_ID);
	if (container) {
		container.style.visibility = "visible";
		container.style.pointerEvents = "auto";
		container.style.zIndex = "30";
	}
	NATIVE_NAVLINK_CLASSES.forEach((cls) => {
		const el = document.querySelector(`.${cls}`);
		el?.classList.remove("active");
		el?.querySelector("a")?.classList.remove("active");
	});
	const navLink = document.getElementById(NAV_ID);
	navLink?.classList.add("active");
	navLink?.querySelector("a")?.classList.add("active");
	document.querySelectorAll(".nav-account-row.is-selected").forEach((el) => {
		el.classList.remove("is-selected");
	});
	NATIVE_NAVLINK_CLASSES.forEach((cls) => {
		const el = document.querySelector(`.${cls}`);
		if (el) el.addEventListener("click", handleNativeNavClick, { capture: true });
	});
	document.querySelectorAll(".nav-account-row").forEach((el) => {
		el.addEventListener("click", handleNativeNavClick, { capture: true });
	});
	window.postMessage({
		namespace: NAMESPACE,
		type: "ACTIVATED"
	}, "*");
	if (!window.location.hash.includes("advanced")) originalUrlPath = window.location.pathname + window.location.search;
	else if (!originalUrlPath) {
		const planLink = document.querySelector(".navlink-budget a");
		if (planLink) {
			const href = planLink.getAttribute("href");
			if (href) originalUrlPath = href;
		}
	}
	if (!originalUrlPath) originalUrlPath = "/budget";
	let targetHref = "";
	if (!window.location.pathname.includes("/budget")) {
		const planLink = document.querySelector(".navlink-budget a");
		if (planLink) {
			const href = planLink.getAttribute("href");
			if (href) targetHref = href;
		}
	}
	updateHash(true, targetHref || void 0);
}
function deactivateMultiMonth(shouldTransitionToBudget = false) {
	const contentArea = document.querySelector(YNAB_CONTENT_SELECTOR);
	if (!contentArea) return;
	const nativeContent = contentArea.children[0];
	if (nativeContent && nativeContent.id !== CONTAINER_ID) nativeContent.style.display = "";
	const container = document.getElementById(CONTAINER_ID);
	if (container) {
		container.style.visibility = "hidden";
		container.style.pointerEvents = "none";
		container.style.zIndex = "-1000";
	}
	const navLink = document.getElementById(NAV_ID);
	navLink?.classList.remove("active");
	navLink?.querySelector("a")?.classList.remove("active");
	if (window.location.pathname.includes("/budget")) {
		const el = document.querySelector(".navlink-budget");
		el?.classList.add("active");
		el?.querySelector("a")?.classList.add("active");
	}
	updateHash(false);
	let targetMonth = "";
	if (shouldTransitionToBudget) {
		if (originalUrlPath) window.history.replaceState(null, "", originalUrlPath);
		const planLink = document.querySelector(".navlink-budget a");
		if (planLink) {
			const href = planLink.getAttribute("href");
			if (href) {
				const match = href.match(/\/budget\/(\d{6})/);
				if (match) targetMonth = match[1];
			}
		}
	}
	window.postMessage({
		namespace: NAMESPACE,
		type: "TRIGGER_NATIVE_REFRESH",
		payload: {
			targetMonth,
			hasEdits: hasEditsInSession
		}
	}, "*");
	hasEditsInSession = false;
}
function invoke() {
	injectNavLink();
	injectContentContainer();
	try {
		const pathMatch = window.location.pathname.match(/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i);
		if (pathMatch) {
			const currentAttr = document.documentElement.getAttribute("data-ynab-active-budget-id");
			if (currentAttr !== pathMatch[1]) {
				document.documentElement.setAttribute("data-ynab-active-budget-id", pathMatch[1]);
				console.log(`[${getTimestamp()}] [Advanced Plan] Dynamically updated data-ynab-active-budget-id attribute:`, pathMatch[1]);
				if (currentAttr) window.postMessage({
					namespace: NAMESPACE,
					type: "BUDGET_SWITCH_STARTING",
					payload: { budgetId: pathMatch[1] }
				}, "*");
			}
		}
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan] Failed to parse budget ID from URL in invoke:`, e);
	}
	const hasHash = window.location.hash.includes("advanced") || initialUrlHadHash;
	const navLink = document.getElementById(NAV_ID);
	const isActive = navLink?.classList.contains("active");
	if (hasHash && navLink && !isActive) {
		initialUrlHadHash = false;
		if (document.getElementById(CONTAINER_ID)) activateMultiMonth();
	} else if (!hasHash && isActive) if (window.location.pathname.includes("/budget")) updateHash(true);
	else deactivateMultiMonth(false);
}
function getTimestamp() {
	const d = /* @__PURE__ */ new Date();
	return d.toTimeString().split(" ")[0] + "." + String(d.getMilliseconds()).padStart(3, "0");
}
console.log(`[${getTimestamp()}] [Advanced Plan] Extension Content Script Loaded.`);
function initExtension() {
	if (!!(document.querySelector(".ember-application") || document.querySelector(".nav-main"))) {
		console.log(`[${getTimestamp()}] [Advanced Plan] YNAB app found, initializing UI...`);
		try {
			const pathMatch = window.location.pathname.match(/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i);
			if (pathMatch) {
				document.documentElement.setAttribute("data-ynab-active-budget-id", pathMatch[1]);
				console.log(`[${getTimestamp()}] [Advanced Plan] Set data-ynab-active-budget-id attribute:`, pathMatch[1]);
			}
		} catch (e) {
			console.warn(`[${getTimestamp()}] [Advanced Plan] Failed to parse budget ID from URL:`, e);
		}
		injectExtensionCSS();
		invoke();
		setInterval(invoke, 500);
		try {
			const origPushState = history.pushState;
			history.pushState = function(...args) {
				const ret = origPushState.apply(this, args);
				invoke();
				return ret;
			};
			const origReplaceState = history.replaceState;
			history.replaceState = function(...args) {
				const ret = origReplaceState.apply(this, args);
				invoke();
				return ret;
			};
		} catch {}
		window.addEventListener("popstate", invoke);
		window.addEventListener("hashchange", invoke);
		return true;
	}
	return false;
}
if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) chrome.storage.local.get({ enabled: true }, (result) => {
	if (!result.enabled) return;
	runInit();
});
else runInit();
function runInit() {
	if (!initExtension()) new MutationObserver((_mutations, obs) => {
		if (initExtension()) obs.disconnect();
	}).observe(document.documentElement, {
		childList: true,
		subtree: true
	});
}
window.addEventListener("ynab-db-mutated", () => {
	console.warn(`[${getTimestamp()}] [Advanced Plan content.ts] Debug ynab-db-mutated event received!`);
});
window.addEventListener("message", (event) => {
	if (!event.data || event.data.namespace !== NAMESPACE) return;
	const { type, success } = event.data;
	if (type === "SYNC_DELTA_SUCCESS") hasEditsInSession = true;
	else if (type === "TRIGGER_NATIVE_REFRESH_RESULT") {
		if (fallbackReloadTimeout) {
			clearTimeout(fallbackReloadTimeout);
			fallbackReloadTimeout = null;
		}
		if (success) {}
	}
	const customEvent = new CustomEvent("YNAB_EXT_MESSAGE", { detail: event.data });
	window.dispatchEvent(customEvent);
});
//#endregion
