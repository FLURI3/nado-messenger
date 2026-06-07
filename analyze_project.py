#!/usr/bin/env python3
"""
File Tree Generator for pet-nado project
Создаёт визуализацию структуры проекта
"""

import os
from pathlib import Path

PROJECT_ROOT = Path(__file__).parent

# Папки для исключения
IGNORE_DIRS = {
    '.git', '.github', '__pycache__', 'node_modules', '.venv', 'venv',
    '.env', 'dist', 'build', '.eggs', '*.egg-info',
    '.pytest_cache', '.mypy_cache', 'htmlcov', 'coverage'
}

# Файлы для исключения
IGNORE_FILES = {
    '.DS_Store', '*.pyc', '*.pyo', '*.egg-info', '*.egg',
    '.env', '.env.local', 'Thumbs.db'
}

def should_ignore(path: Path) -> bool:
    """Проверить, нужно ли исключить файл/папку"""
    name = path.name
    
    # Проверить точные совпадения
    if name in IGNORE_DIRS or name in IGNORE_FILES:
        return True
    
    # Проверить шаблоны
    for pattern in IGNORE_DIRS | IGNORE_FILES:
        if '*' in pattern:
            from fnmatch import fnmatch
            if fnmatch(name, pattern):
                return True
    
    return False


def get_file_tree(path: Path, prefix: str = "", is_last: bool = True) -> str:
    """Рекурсивно построить дерево файлов"""
    tree = ""
    
    if not path.is_dir():
        return ""
    
    try:
        entries = sorted([e for e in path.iterdir() if not should_ignore(e)])
    except PermissionError:
        return ""
    
    for i, entry in enumerate(entries):
        is_last_entry = i == len(entries) - 1
        current_prefix = "└── " if is_last_entry else "├── "
        tree += f"{prefix}{current_prefix}{entry.name}\n"
        
        if entry.is_dir():
            next_prefix = prefix + ("    " if is_last_entry else "│   ")
            tree += get_file_tree(entry, next_prefix, is_last_entry)
    
    return tree


def count_lines(file_path: Path) -> int:
    """Подсчитать количество строк в файле"""
    try:
        with open(file_path, 'r', encoding='utf-8') as f:
            return len(f.readlines())
    except:
        return 0


def analyze_codebase():
    """Проанализировать кодовую базу"""
    stats = {
        'python': [],
        'typescript': [],
        'json': [],
        'yaml': [],
        'markdown': [],
        'other': []
    }
    
    for root, dirs, files in os.walk(PROJECT_ROOT):
        # Очистить dirs от игнорируемых папок
        dirs[:] = [d for d in dirs if not should_ignore(Path(d))]
        
        for file in files:
            file_path = Path(root) / file
            if should_ignore(file_path):
                continue
            
            ext = file_path.suffix.lower()
            lines = count_lines(file_path)
            rel_path = file_path.relative_to(PROJECT_ROOT)
            
            entry = (str(rel_path), lines)
            
            if ext == '.py':
                stats['python'].append(entry)
            elif ext in ['.ts', '.tsx']:
                stats['typescript'].append(entry)
            elif ext == '.json':
                stats['json'].append(entry)
            elif ext in ['.yml', '.yaml']:
                stats['yaml'].append(entry)
            elif ext == '.md':
                stats['markdown'].append(entry)
            else:
                stats['other'].append(entry)
    
    return stats


def main():
    """Главная функция"""
    print("=" * 80)
    print("📂 PET-NADO MESSENGER - ФАЙЛОВАЯ СТРУКТУРА")
    print("=" * 80)
    print()
    
    # Дерево файлов
    print("📁 Структура проекта:")
    print()
    print("pet-nado/")
    tree = get_file_tree(PROJECT_ROOT)
    print(tree)
    
    print()
    print("=" * 80)
    print("📊 СТАТИСТИКА КОДА")
    print("=" * 80)
    print()
    
    stats = analyze_codebase()
    
    # Python
    if stats['python']:
        print(f"🐍 Python файлы ({len(stats['python'])} файлов)")
        total_lines = 0
        for file_path, lines in sorted(stats['python']):
            print(f"  {file_path:50} {lines:5} строк")
            total_lines += lines
        print(f"  {'ИТОГО':50} {total_lines:5} строк")
        print()
    
    # TypeScript
    if stats['typescript']:
        print(f"📘 TypeScript файлы ({len(stats['typescript'])} файлов)")
        total_lines = 0
        for file_path, lines in sorted(stats['typescript']):
            print(f"  {file_path:50} {lines:5} строк")
            total_lines += lines
        print(f"  {'ИТОГО':50} {total_lines:5} строк")
        print()
    
    # JSON
    if stats['json']:
        print(f"📋 JSON файлы ({len(stats['json'])} файлов)")
        for file_path, lines in sorted(stats['json']):
            print(f"  {file_path:50} {lines:5} строк")
        print()
    
    # YAML
    if stats['yaml']:
        print(f"⚙️  YAML файлы ({len(stats['yaml'])} файлов)")
        for file_path, lines in sorted(stats['yaml']):
            print(f"  {file_path:50} {lines:5} строк")
        print()
    
    # Markdown
    if stats['markdown']:
        print(f"📝 Markdown файлы ({len(stats['markdown'])} файлов)")
        total_lines = 0
        for file_path, lines in sorted(stats['markdown']):
            print(f"  {file_path:50} {lines:5} строк")
            total_lines += lines
        print(f"  {'ИТОГО':50} {total_lines:5} строк")
        print()
    
    # Other
    if stats['other']:
        print(f"📄 Другие файлы ({len(stats['other'])} файлов)")
        for file_path, lines in sorted(stats['other']):
            print(f"  {file_path}")
        print()
    
    print("=" * 80)
    
    # Общая статистика
    total_files = sum(len(v) for v in stats.values())
    total_lines = sum(sum(lines for _, lines in v) for v in stats.values())
    
    print(f"📌 ОБЩАЯ СТАТИСТИКА")
    print(f"  Всего файлов: {total_files}")
    print(f"  Всего строк кода: {total_lines:,}")
    print(f"  Python: {sum(lines for _, lines in stats['python']):,} строк")
    print(f"  TypeScript: {sum(lines for _, lines in stats['typescript']):,} строк")
    print(f"  Документация: {sum(lines for _, lines in stats['markdown']):,} строк")
    print()
    print("=" * 80)


if __name__ == "__main__":
    main()
