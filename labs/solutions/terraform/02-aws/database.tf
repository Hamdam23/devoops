resource "aws_db_subnet_group" "orders" {
  name_prefix = "${local.name}-"
  subnet_ids  = aws_subnet.private[*].id
}

resource "aws_db_instance" "orders" {
  identifier_prefix = "${local.name}-"

  engine         = "postgres"
  engine_version = "18"
  instance_class = var.db_instance_class

  allocated_storage = 20
  storage_type      = "gp3"
  storage_encrypted = true

  db_name                     = "orders"
  username                    = "orders"
  manage_master_user_password = true # AWS creates the password and keeps it in Secrets Manager

  db_subnet_group_name   = aws_db_subnet_group.orders.name
  vpc_security_group_ids = [aws_security_group.db.id]
  publicly_accessible    = false

  backup_retention_period = 7
  deletion_protection     = var.environment == "production"
  skip_final_snapshot     = var.environment != "production"
  final_snapshot_identifier = (
    var.environment == "production" ? "${local.name}-final" : null
  )
}
