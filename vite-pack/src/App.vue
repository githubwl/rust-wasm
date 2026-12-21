<script setup lang="ts">
import { ref, onMounted } from "vue";
import init, { greet } from "../rust-lib/pkg/rust_lib";

const message = ref("");

onMounted(async () => {
  await init();
  message.value = greet("Vue + Rust WASM");
});
</script>

<template>
  <div>{{ message }}</div>
</template>
