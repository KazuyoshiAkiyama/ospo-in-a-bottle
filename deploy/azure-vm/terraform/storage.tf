# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0
resource "random_string" "storage" {
  length  = 4
  upper   = false
  special = false
}

resource "azurerm_storage_account" "main" {
  # prefix と environment は英数だけなので、アカウント名も英数になる。
  name                            = substr("${var.prefix}${var.environment}${random_string.storage.result}", 0, 24)
  resource_group_name             = azurerm_resource_group.main.name
  location                        = azurerm_resource_group.main.location
  account_kind                    = "StorageV2"
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  min_tls_version                 = "TLS1_2"
  https_traffic_only_enabled      = true
  shared_access_key_enabled       = false
  allow_nested_items_to_be_public = false

  # 匿名アクセスは禁止する。VM からのアップロードは、パブリックエンドポイント越しの Azure AD で行う。
  # プライベートエンドポイントは付けない。
  public_network_access_enabled = true
}

resource "azurerm_storage_container" "backup" {
  name                  = "backup"
  storage_account_id    = azurerm_storage_account.main.id
  container_access_type = "private"
}

resource "azurerm_storage_container" "archive" {
  for_each              = { for year in var.archive_fiscal_years : tostring(year) => year }
  name                  = "archive-fy${each.key}"
  storage_account_id    = azurerm_storage_account.main.id
  container_access_type = "private"
}

resource "azurerm_storage_container_immutability_policy" "archive" {
  for_each                              = azurerm_storage_container.archive
  storage_container_resource_manager_id = each.value.resource_manager_id
  immutability_period_in_days           = local.retention_days
  locked                                = false

  # ロックは手動。あとから Azure 側でロックしても、apply で解除しようとしない。
  lifecycle {
    ignore_changes = [locked]
  }
}

resource "azurerm_role_assignment" "backup" {
  scope                            = "${azurerm_storage_account.main.id}/blobServices/default/containers/${azurerm_storage_container.backup.name}"
  role_definition_name             = "Storage Blob Data Contributor"
  principal_id                     = azurerm_user_assigned_identity.vm.principal_id
  skip_service_principal_aad_check = true
}

resource "azurerm_role_assignment" "archive" {
  for_each                         = azurerm_storage_container.archive
  scope                            = "${azurerm_storage_account.main.id}/blobServices/default/containers/${each.value.name}"
  role_definition_name             = "Storage Blob Data Contributor"
  principal_id                     = azurerm_user_assigned_identity.vm.principal_id
  skip_service_principal_aad_check = true
}
