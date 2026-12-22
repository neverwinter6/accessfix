# Fine-tuned local model

AccessFix uses `accessfix-qwen3.5-9b`, a LoRA fine-tune of Qwen3.5-9B. It runs on this computer
through Ollama, so the default setup needs no cloud API key. An Anthropic API-key mode is still
available in **Account & settings** for anyone who prefers it.

The base model is Qwen3.5-9B, a multimodal model. The adapter is trained on text edits and applied
to the base weights; the base model keeps its vision projector for screenshots and alt text.

## Data

The examples come from real axe violations captured by this repository's scanner:

- `data/cases.json`: violations from the demo shop and the plain HTML library, with their source
  lines and screenshots.
- `data/gold.json`: the expected `oldText`, `newText` and explanation for every edit group.
- `data/train.jsonl` / `data/eval.jsonl`: demo shop (14 edit groups) and held-out library (8 groups),
  for the vision collator. `train_text.jsonl` / `eval_text.jsonl` are the text-only versions used
  for packed-GGUF training (11 and 7 examples).
- `build_data.ts` builds the prompts with the same `fixRequest()` function the agent uses at runtime.

The library site is held out from training so the evaluation measures an unseen site.

## Training environment

The model was trained on an RTX 5060 with 8 GB VRAM using an Unsloth overlay environment
(`training/.venv`, ignored by git). The relevant versions are:

- Unsloth `2026.12.14`, Unsloth Zoo `2026.12.11`
- Transformers `5.18.0`, tokenizers `0.23.3`, gguf `0.19.0`
- PyTorch `2.11.0+cu130` already installed by Unsloth Studio

For a fresh setup, use the Python from Unsloth Studio or a CUDA environment and install those
versions. Packed-GGUF training needs the newer Unsloth build; older Unsloth versions do not have
`gguf_packed`.

The base weights are the installed `qwen3.5:9b` GGUF. On this machine they are hard-linked here:

```text
training/models/qwen3.5-9b/Qwen3.5-9B-Q4_K_M.gguf
training/models/qwen3.5-9b/mmproj-F16.gguf
```

The main blob is the `application/vnd.ollama.image.model` layer in
`~/.ollama/models/manifests/registry.ollama.ai/library/qwen3.5/9b`; the projector is the
`application/vnd.ollama.image.projector` layer. Pull the base first with `ollama pull qwen3.5:9b`.

## Train

Run from the repository root. These environment variables keep the Triton/Torch caches in the
workspace and make Windows use the pure-PyTorch path when no MSVC compiler is
available for Triton:

```powershell
$py = "training\.venv\Scripts\python.exe"
$env:HF_HOME = (Join-Path $PWD "training\outputs\hf-cache")
$env:TEMP = (Join-Path $PWD "training\outputs\tmp")
$env:TMP = $env:TEMP
$env:TRITON_CACHE_DIR = (Join-Path $PWD "training\outputs\triton-cache")
$env:TORCHINDUCTOR_CACHE_DIR = (Join-Path $PWD "training\outputs\torchinductor-cache")
$env:TORCH_EXTENSIONS_DIR = (Join-Path $PWD "training\outputs\torch-extensions")
$env:UNSLOTH_COMPILE_DISABLE = "1"
$env:UNSLOTH_DISABLE_VENDORED_FLA = "1"
$env:USE_HUB_KERNELS = "0"
$env:UNSLOTH_LLAMA_CPP_PATH = (Join-Path $PWD "training\models\llama.cpp")
$env:UNSLOTH_LLAMA_CPP_CONVERTER_CACHE = (Join-Path $PWD "training\outputs\llama-converter")

npm run data
& $py training\train_gguf.py
```

The default run trains 4 epochs with batch size 1 and gradient accumulation 2 (24 optimizer steps on
11 examples). On the 8 GB card, Unsloth offloads 19 of the 32 decoder layers to system RAM and the
run takes roughly 20 minutes. The LoRA adapter is written to `training/outputs/accessfix-lora`.

If your machine has MSVC for Triton, you can leave out the pure-PyTorch switches. The run still
works, but the first steps compile kernels.

## Export and register with Ollama

The adapter is exported as a small GGUF for reuse, and as a merged GGUF because Ollama 0.40 no longer
accepts LoRA adapters directly. Export needs a writable copy of Unsloth's `llama.cpp` directory;
this is why `UNSLOTH_LLAMA_CPP_PATH` points inside `training/models`. Copy it once from
`~/.unsloth/llama.cpp` if it is missing.

```powershell
& $py training\export_lora_gguf.py --mode lora
& $py training\export_lora_gguf.py --mode merged --quantization q4_k_m --output training\models\accessfix-merged
```

Then create the Ollama model. The PowerShell script adds the base model's vision projector and the
Qwen3.5 renderer/parser:

```powershell
powershell -ExecutionPolicy Bypass -File training\create_ollama_model.ps1
```

Check it:

```bash
ollama list | grep accessfix
```

## Evaluate

```bash
npm run eval:local -- --model accessfix-qwen3.5-9b --data training/data/eval_text.jsonl
```

The script reports exact `oldText` and `newText` matches, whether the edit adds the expected
attribute, and whether it applies to the source. For an end-to-end check, run the full agent on the
demo shop and then on the held-out library with the local provider selected.
