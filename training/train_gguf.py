"""Fine-tune the local Qwen3.5-9B GGUF with a LoRA adapter.

This path trains from the packed GGUF that Ollama already has on disk, so it
needs no multi-gigabyte Hugging Face download. The examples are text-only; the
LoRA is attached to the same base model, which keeps its vision projector.
"""

import argparse
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent
os.environ.setdefault("HF_HOME", str(ROOT / "outputs" / "hf-cache"))
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

import unsloth  # noqa: E402
import torch  # noqa: E402
from datasets import load_dataset  # noqa: E402
from trl import SFTConfig, SFTTrainer  # noqa: E402
from unsloth import FastLanguageModel  # noqa: E402
from unsloth.chat_templates import train_on_responses_only  # noqa: E402


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default=str(ROOT / "models" / "qwen3.5-9b" / "Qwen3.5-9B-Q4_K_M.gguf"))
    parser.add_argument("--train", default=str(ROOT / "data" / "train_text.jsonl"))
    parser.add_argument("--output", default=str(ROOT / "outputs" / "accessfix-lora"))
    parser.add_argument("--max-length", type=int, default=3072)
    parser.add_argument("--batch-size", type=int, default=1)
    parser.add_argument("--grad-accum", type=int, default=2)
    parser.add_argument("--epochs", type=float, default=4.0)
    parser.add_argument("--max-steps", type=int, default=-1)
    parser.add_argument("--learning-rate", type=float, default=2e-4)
    parser.add_argument("--rank", type=int, default=16)
    parser.add_argument("--seed", type=int, default=3407)
    parser.add_argument("--offload", default="auto", help="auto, or a layer count")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    print(json.dumps(vars(args), indent=2))
    print("CUDA:", torch.cuda.is_available(), torch.cuda.get_device_name(0) if torch.cuda.is_available() else "none")

    base = Path(args.base)
    model, tokenizer = FastLanguageModel.from_pretrained(
        model_name=str(base.parent),
        gguf_file=base.name,
        gguf_packed=True,
        max_seq_length=args.max_length,
        load_in_4bit=False,
        offload_layers=args.offload,
    )
    print("Tokenizer:", type(tokenizer).__name__)

    model = FastLanguageModel.get_peft_model(
        model,
        r=args.rank,
        lora_alpha=args.rank,
        lora_dropout=0,
        bias="none",
        target_modules=[
            "q_proj",
            "k_proj",
            "v_proj",
            "o_proj",
            "gate_proj",
            "up_proj",
            "down_proj",
            "in_proj_qkv",
            "in_proj_z",
            "out_proj",
        ],
        use_gradient_checkpointing="unsloth",
        random_state=args.seed,
    )

    dataset = load_dataset("json", data_files={"train": args.train}, split="train")
    dataset = dataset.map(
        lambda example: {"text": tokenizer.apply_chat_template(example["messages"], tokenize=False, add_generation_prompt=False)},
        remove_columns=["messages", "expected"],
    )
    print("Training examples:", len(dataset))
    print("First sequence tokens:", len(tokenizer(dataset[0]["text"]).input_ids))

    output = Path(args.output)
    output.mkdir(parents=True, exist_ok=True)
    trainer = SFTTrainer(
        model=model,
        tokenizer=tokenizer,
        train_dataset=dataset,
        args=SFTConfig(
            dataset_text_field="text",
            max_length=args.max_length,
            per_device_train_batch_size=args.batch_size,
            gradient_accumulation_steps=args.grad_accum,
            warmup_steps=2,
            num_train_epochs=args.epochs,
            max_steps=args.max_steps,
            learning_rate=args.learning_rate,
            logging_steps=1,
            optim="adamw_8bit",
            weight_decay=0.001,
            lr_scheduler_type="linear",
            seed=args.seed,
            output_dir=str(output),
            report_to="none",
            save_strategy="no",
        ),
    )
    trainer = train_on_responses_only(
        trainer,
        instruction_part="<|im_start|>user\n",
        response_part="<|im_start|>assistant\n",
    )

    stats = trainer.train()
    model.save_pretrained(str(output))
    tokenizer.save_pretrained(str(output))
    metrics = dict(stats.metrics)
    (output / "training_metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
