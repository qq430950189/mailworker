#!/usr/bin/env python3
import os
import argparse

# 默认忽略的后缀名（黑名单），可根据需要修改
DEFAULT_IGNORE_EXTS = {'.pyc', '.class', '.o', '.exe', '.dll', '.so', '.jar', '.war', '.bin'}
# 默认忽略的文件夹名称
DEFAULT_IGNORE_DIRS = {'.git', '.svn', '__pycache__', '.idea', '.vscode'}

def is_binary_file(filepath):
    """通过读取前1k字节判断是否为二进制文件"""
    try:
        with open(filepath, 'rb') as f:
            chunk = f.read(1024)
            return b'\0' in chunk
    except Exception:
        return True
    return False

def walk_and_collect(current_dir, output_abs_path, script_abs_path, max_children, prefix=""):
    """
    递归遍历目录，排除特定文件和目录。
    """
    try:
        items = sorted(os.listdir(current_dir))
    except PermissionError:
        return [f"{prefix}├── [权限拒绝]"], []

    tree_lines = []
    files_to_merge = []

    for i, item in enumerate(items):
        path = os.path.join(current_dir, item)
        abs_path = os.path.abspath(path)
        
        # 1. 核心过滤：排除输出文件和脚本自身
        if abs_path == output_abs_path or abs_path == script_abs_path:
            continue
        
        is_last = (i == len(items) - 1)
        connector = "└── " if is_last else "├── "
        child_prefix = "    " if is_last else "│   "

        if os.path.isdir(path):
            # 2. 文件夹过滤：排除特定名称的目录（如 .git）
            if item in DEFAULT_IGNORE_DIRS:
                tree_lines.append(f"{prefix}{connector}{item}/ [已忽略]")
                continue
                
            try:
                children = os.listdir(path)
                child_count = len(children)
            except PermissionError:
                child_count = 0
            
            # 3. 数量过滤：排除缓存类目录 (npm, maven 等)
            if child_count > max_children:
                tree_lines.append(f"{prefix}{connector}{item}/ [跳过: 包含 {child_count} 个项, 超过阈值 {max_children}]")
            else:
                tree_lines.append(f"{prefix}{connector}{item}/")
                sub_lines, sub_files = walk_and_collect(path, output_abs_path, script_abs_path, max_children, prefix + child_prefix)
                tree_lines.extend(sub_lines)
                files_to_merge.extend(sub_files)
        else:
            # 4. 后缀过滤
            ext = os.path.splitext(item)[1].lower()
            if ext in DEFAULT_IGNORE_EXTS:
                tree_lines.append(f"{prefix}{connector}{item} [黑名单后缀]")
                continue

            tree_lines.append(f"{prefix}{connector}{item}")
            files_to_merge.append(path)

    return tree_lines, files_to_merge

def main():
    parser = argparse.ArgumentParser(description="代码目录合并工具")
    parser.add_argument('-d', '--dir', default='.', help='目标目录')
    parser.add_argument('-o', '--output', default='merged_project.txt', help='输出文件名')
    parser.add_argument('-c', '--max-children', type=int, default=50, help='子目录文件数拦截阈值')
    parser.add_argument('-s', '--max-size', type=int, default=1048576, help='单文件最大体积(Byte)')
    parser.add_argument('-b', '--include-binary', action='store_true', help='强制包含二进制文件')
    
    args = parser.parse_args()

    target_dir = os.path.abspath(args.dir)
    output_file = os.path.abspath(args.output)
    script_file = os.path.abspath(__file__) # 获取当前脚本绝对路径
    
    print(f"[*] 正在分析: {target_dir}")
    
    tree_lines, files_to_merge = walk_and_collect(target_dir, output_file, script_file, args.max_children)
    
    with open(output_file, 'w', encoding='utf-8') as out:
        # 写入结构
        out.write("="*30 + " DIRECTORY TREE " + "="*30 + "\n")
        out.write(f"{os.path.basename(target_dir)}/\n" + "\n".join(tree_lines) + "\n\n")

        # 写入内容
        out.write("="*30 + " FILE CONTENTS " + "="*30 + "\n")
        for fpath in files_to_merge:
            rel_path = os.path.relpath(fpath, target_dir)
            f_size = os.path.getsize(fpath)

            if f_size > args.max_size:
                out.write(f"\n[SKIP LARGE FILE]: {rel_path} ({f_size/1024:.1f} KB)\n")
                continue
            
            if not args.include_binary and is_binary_file(fpath):
                out.write(f"\n[SKIP BINARY]: {rel_path}\n")
                continue

            out.write(f"\n\n{'#'*80}\n")
            out.write(f"### FILE: {rel_path}\n")
            out.write(f"{'#'*80}\n\n")
            
            try:
                with open(fpath, 'r', encoding='utf-8', errors='replace') as f:
                    out.write(f.read())
            except Exception as e:
                out.write(f"\n[READ ERROR]: {str(e)}\n")

    print(f"[*] 完成！结果已保存至: {args.output}")

if __name__ == "__main__":
    main()