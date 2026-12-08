import mysql, { Pool, PoolOptions, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { testConfig } from '../testConfig';

export type SqlParam = string | number | boolean | null | Date | Buffer;

export interface AppointmentRow extends RowDataPacket {
  id: number;
  create_datetime: Date | string | null;
  update_datetime: Date | string | null;
  book_datetime: Date | string | null;
  start_datetime: Date | string;
  end_datetime: Date | string;
  location: string | null;
  meeting_link: string | null;
  notes: string | null;
  hash: string | null;
  color: string | null;
  status: string | null;
  is_unavailability: number;
  id_users_provider: number | null;
  id_users_customer: number | null;
  id_services: number | null;
}

export interface UserRow extends RowDataPacket {
  id: number;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone_number: string | null;
  timezone: string | null;
  id_roles: number | null;
}

export interface ServiceRow extends RowDataPacket {
  id: number;
  name: string | null;
  duration: number | null;
  price: string | number | null;
  currency: string | null;
  slot_interval: number | null;
  attendants_number: number | null;
  is_private: number | null;
}

export interface WorkingPlanExceptionRow extends RowDataPacket {
  id: number;
  start_date: Date | string;
  end_date: Date | string;
  start_time: string | null;
  end_time: string | null;
  breaks: string | null;
  id_users_provider: number;
}

export class DBActions {
  private pool: Pool | null = null;

  async connect(customConfig?: Partial<PoolOptions>): Promise<void> {
    if (this.pool) {
      return;
    }

    this.pool = mysql.createPool({
      host: customConfig?.host ?? testConfig.dbHost,
      port: customConfig?.port ?? testConfig.dbPort,
      user: customConfig?.user ?? testConfig.dbUser,
      password: customConfig?.password ?? testConfig.dbPassword,
      database: customConfig?.database ?? testConfig.dbName,
      waitForConnections: true,
      connectionLimit: 10,
      dateStrings: true,
    });

    await this.pool.query('SELECT 1');
  }

  private getPool(): Pool {
    if (!this.pool) {
      throw new Error('MySQL pool is not initialised. Call connect() before executing queries.');
    }
    return this.pool;
  }

  async query<T extends Record<string, unknown> = RowDataPacket>(
    sql: string,
    params: SqlParam[] = [],
  ): Promise<T[]> {
    const [rows] = await this.getPool().execute<RowDataPacket[]>(sql, params);
    return rows as unknown as T[];
  }

  async execute(sql: string, params: SqlParam[] = []): Promise<ResultSetHeader> {
    const [result] = await this.getPool().execute<ResultSetHeader>(sql, params);
    return result;
  }

  async close(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }

  async getAppointmentById(id: number): Promise<AppointmentRow | null> {
    const rows = await this.query<AppointmentRow>(
      `SELECT * FROM ea_appointments WHERE id = ? AND is_unavailability = 0 LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }

  async getAppointmentByHash(hash: string): Promise<AppointmentRow | null> {
    const rows = await this.query<AppointmentRow>(
      `SELECT * FROM ea_appointments WHERE hash = ? AND is_unavailability = 0 LIMIT 1`,
      [hash],
    );
    return rows[0] ?? null;
  }

  async getAppointmentsForProviderOnDate(
    providerId: number,
    dateYmd: string,
  ): Promise<AppointmentRow[]> {
    return this.query<AppointmentRow>(
      `SELECT * FROM ea_appointments
       WHERE id_users_provider = ?
         AND is_unavailability = 0
         AND DATE(start_datetime) = ?
       ORDER BY start_datetime ASC, id ASC`,
      [providerId, dateYmd],
    );
  }

  async getOverlappingAppointments(
    providerId: number,
    startDatetime: string,
    endDatetime: string,
  ): Promise<AppointmentRow[]> {
    return this.query<AppointmentRow>(
      `SELECT * FROM ea_appointments
       WHERE id_users_provider = ?
         AND is_unavailability = 0
         AND start_datetime < ?
         AND end_datetime > ?
       ORDER BY start_datetime ASC, id ASC`,
      [providerId, endDatetime, startDatetime],
    );
  }

  async getAppointmentWithRelations(appointmentId: number): Promise<
    | (RowDataPacket & {
        appointment_id: number;
        start_datetime: string;
        end_datetime: string;
        hash: string;
        status: string | null;
        notes: string | null;
        service_id: number;
        service_name: string;
        service_duration: number;
        provider_id: number;
        provider_email: string;
        customer_id: number;
        customer_email: string;
      })
    | null
  > {
    const rows = await this.query(
      `SELECT
         a.id AS appointment_id,
         a.start_datetime,
         a.end_datetime,
         a.hash,
         a.status,
         a.notes,
         s.id AS service_id,
         s.name AS service_name,
         s.duration AS service_duration,
         p.id AS provider_id,
         p.email AS provider_email,
         c.id AS customer_id,
         c.email AS customer_email
       FROM ea_appointments a
       INNER JOIN ea_services s ON s.id = a.id_services
       INNER JOIN ea_users p ON p.id = a.id_users_provider
       INNER JOIN ea_users c ON c.id = a.id_users_customer
       WHERE a.id = ? AND a.is_unavailability = 0
       LIMIT 1`,
      [appointmentId],
    );
    return (rows[0] as never) ?? null;
  }

  async getCustomerByEmail(email: string): Promise<UserRow | null> {
    const rows = await this.query<UserRow>(
      `SELECT u.*
       FROM ea_users u
       INNER JOIN ea_roles r ON r.id = u.id_roles
       WHERE u.email = ? AND r.slug = 'customer'
       LIMIT 1`,
      [email],
    );
    return rows[0] ?? null;
  }

  async getCustomerById(id: number): Promise<UserRow | null> {
    const rows = await this.query<UserRow>(
      `SELECT u.*
       FROM ea_users u
       INNER JOIN ea_roles r ON r.id = u.id_roles
       WHERE u.id = ? AND r.slug = 'customer'
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }

  async getServiceById(id: number): Promise<ServiceRow | null> {
    const rows = await this.query<ServiceRow>(`SELECT * FROM ea_services WHERE id = ? LIMIT 1`, [
      id,
    ]);
    return rows[0] ?? null;
  }

  async getProviderById(id: number): Promise<UserRow | null> {
    const rows = await this.query<UserRow>(
      `SELECT u.*
       FROM ea_users u
       INNER JOIN ea_roles r ON r.id = u.id_roles
       WHERE u.id = ? AND r.slug = 'provider'
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }

  async getWorkingPlanExceptionsByProvider(providerId: number): Promise<WorkingPlanExceptionRow[]> {
    return this.query<WorkingPlanExceptionRow>(
      `SELECT * FROM ea_working_plan_exceptions WHERE id_users_provider = ? ORDER BY id ASC`,
      [providerId],
    );
  }

  async getSettingValue(name: string): Promise<string | null> {
    const rows = await this.query<RowDataPacket & { value: string | null }>(
      `SELECT value FROM ea_settings WHERE name = ? LIMIT 1`,
      [name],
    );
    return rows[0]?.value ?? null;
  }

  async deleteAppointmentById(id: number): Promise<number> {
    const res = await this.execute(`DELETE FROM ea_appointments WHERE id = ?`, [id]);
    return res.affectedRows;
  }

  async deleteCustomerById(id: number): Promise<number> {
    await this.execute(`DELETE FROM ea_appointments WHERE id_users_customer = ?`, [id]);
    const res = await this.execute(`DELETE FROM ea_users WHERE id = ?`, [id]);
    return res.affectedRows;
  }

  async deleteCustomerByEmail(email: string): Promise<number> {
    const customer = await this.getCustomerByEmail(email);
    if (!customer) {
      return 0;
    }
    return this.deleteCustomerById(customer.id);
  }
}
