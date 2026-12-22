"""Merge the LoRA adapter and export GGUF + vision projector files for Ollama."""

import argparse
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent
os.environ.setdefault("HF_HOME", str(ROOT / "outputs" / "hf-cache"))
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

import unsloth  # noqa: E402
import torch  # noqa: E402
from unsloth import FastVisionModel  # noqa: E402


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--lora", default=str(ROOT / "outputs" / "accessfix-lora"))
    parser.add_argument("--output", default=str(ROOT / "models" / "accessfix-qwen3.5-2b"))
    parser.add_argument("--quantization", default="q4_k_m")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    print("CUDA:", torch.cuda.is_available(), torch.cuda.get_device_name(0) if torch.cuda.is_available() else "none")
    model, processor = FastVisionModel.from_pretrained(
        model_name=args.lora,
        load_in_4bit=False,
        use_gradient_checkpointing="unsloth",
    )
    output = Path(args.output)
    output.mkdir(parents=True, exist_ok=True)
    FastVisionModel.for_inference(model)
    model.save_pretrained_gguf(str(output), processor, quantization_method=args.quantization)
    print(f"GGUF files written to {output}")


if __name__ == "__main__":
    main()
