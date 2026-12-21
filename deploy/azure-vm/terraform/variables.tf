# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0
variable "subscription_id" {
  type        = string
  description = "デプロイ先の Azure サブスクリプション ID。"
}

variable "prefix" {
  type        = string
  description = "リソース名の接頭辞。小文字と数字だけ、2〜8 文字。"

  validation {
    condition     = can(regex("^[a-z0-9]{2,8}$", var.prefix))
    error_message = "prefix は小文字と数字の 2〜8 文字にしてください。"
  }
}

variable "environment" {
  type        = string
  description = "環境名。小文字と数字だけ、2〜6 文字。例: prod。"

  validation {
    condition     = can(regex("^[a-z0-9]{2,6}$", var.environment))
    error_message = "environment は小文字と数字の 2〜6 文字にしてください。"
  }
}

variable "location" {
  type        = string
  description = "リージョン。既定は Japan East。"
  default     = "japaneast"
}

variable "vm_size" {
  type        = string
  description = "VM サイズ。既定は Standard_D4s_v5。Standard_D2s_v5 も選べます。"
  default     = "Standard_D4s_v5"

  validation {
    condition     = contains(["Standard_D4s_v5", "Standard_D2s_v5"], var.vm_size)
    error_message = "vm_size は Standard_D4s_v5 または Standard_D2s_v5 だけです。"
  }
}

variable "admin_ssh_public_key" {
  type        = string
  description = "管理ユーザー ospo の SSH 公開鍵。パスワード認証は使いません。"
}

variable "admin_source_cidrs" {
  type        = list(string)
  description = "SSH を許可する管理元 CIDR。空なら 22 番は開けません。"
  default     = []

  validation {
    condition     = alltrue([for cidr in var.admin_source_cidrs : can(cidrhost(cidr, 0))])
    error_message = "admin_source_cidrs は CIDR のリストにしてください。"
  }
}

variable "enable_bastion" {
  type        = bool
  description = "Azure Bastion を足すか。既定は false。"
  default     = false
}

variable "data_disk_size_gb" {
  type        = number
  description = "データディスクの容量（GB）。PostgreSQL と添付とバックアップ作業用。仮置きは 256。"
  default     = 256

  validation {
    condition     = var.data_disk_size_gb >= 32 && var.data_disk_size_gb <= 4096
    error_message = "data_disk_size_gb は 32 から 4096 です。"
  }
}

variable "archive_fiscal_years" {
  type        = list(number)
  description = "年度アーカイブ用コンテナー archive-fyYYYY を作る年度。不変期間は retention.tf を参照します。"
  default     = [2026]

  validation {
    condition     = alltrue([for year in var.archive_fiscal_years : year >= 2000 && year <= 2100])
    error_message = "archive_fiscal_years は 2000 から 2100 の年度です。"
  }
}

variable "enable_vm_backup" {
  type        = bool
  description = "Recovery Services による日次の VM バックアップを作るか。"
  default     = true
}

variable "vm_backup_retention_days" {
  type        = number
  description = "VM バックアップの日次保持。仮置きは 14。Azure Backup の下限は 7。"
  default     = 14

  validation {
    condition     = var.vm_backup_retention_days >= 7 && var.vm_backup_retention_days <= 9999
    error_message = "vm_backup_retention_days は 7 から 9999 です。"
  }
}
