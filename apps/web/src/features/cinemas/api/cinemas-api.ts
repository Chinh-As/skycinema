import {
  cinemaResponseSchema,
  defaultPricesResponseSchema,
  type PriceSheet,
  cinemaRoomResponseSchema,
  cinemaRoomSeatsResponseSchema,
  cinemaRoomsListResponseSchema,
  cinemasListResponseSchema,
  type Cinema,
  type CinemaRoom,
  type CinemaRoomSeats,
  type SaveRoomSeats,
  type CreateCinema,
  type CreateCinemaRoom,
} from '@skycinema/contracts';
import type { z } from 'zod';
import { ApiError, apiClient } from '../../../lib/api';

export type CinemaAdminApi = {
  listCinemas(
    page: number,
  ): Promise<z.output<typeof cinemasListResponseSchema>>;
  defaultPrices(
    cinemaId: string,
    prices?: PriceSheet,
  ): Promise<PriceSheet | null>;
  getCinema(cinemaId: string): Promise<Cinema>;
  saveCinema(input: CreateCinema, cinemaId?: string): Promise<Cinema>;
  listRooms(
    cinemaId: string,
    page: number,
  ): Promise<z.output<typeof cinemaRoomsListResponseSchema>>;
  getRoom(cinemaId: string, roomId: string): Promise<CinemaRoom>;
  saveRoom(
    cinemaId: string,
    input: CreateCinemaRoom,
    roomId?: string,
  ): Promise<CinemaRoom>;
  getSeats(cinemaId: string, roomId: string): Promise<CinemaRoomSeats>;
  saveSeats(
    cinemaId: string,
    roomId: string,
    input: SaveRoomSeats,
  ): Promise<CinemaRoomSeats>;
};

export class CinemaAdminError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export const CINEMA_PAGE_SIZE = 20;

export function createCoreCinemaApi(token: string): CinemaAdminApi {
  async function request<S extends z.ZodType>(
    path: string,
    schema: S,
    method = 'GET',
    input?: object,
  ): Promise<z.output<S>> {
    try {
      return await apiClient.request(`/cinemas${path}`, {
        method,
        accessToken: token,
        body: input,
        schema,
        redirect: 'error',
        timeoutMs: 10_000,
      });
    } catch (error) {
      if (error instanceof ApiError) {
        if (
          error.code === 'NETWORK_ERROR' ||
          error.code === 'REQUEST_TIMEOUT'
        ) {
          throw new CinemaAdminError(
            'Không thể kết nối Core. Hãy kiểm tra dịch vụ rồi thử lại.',
            503,
          );
        }
        if (error.code === 'INVALID_RESPONSE') {
          throw new CinemaAdminError('Core trả về dữ liệu không hợp lệ.', 502);
        }
        throw new CinemaAdminError(error.message, error.status);
      }
      throw new CinemaAdminError(
        'Không thể kết nối Core. Hãy kiểm tra dịch vụ rồi thử lại.',
        503,
      );
    }
  }

  const cinemaPath = (id: string) => `/${encodeURIComponent(id)}`;
  const roomPath = (cinemaId: string, roomId?: string) =>
    `${cinemaPath(cinemaId)}/rooms${roomId ? `/${encodeURIComponent(roomId)}` : ''}`;
  const pagination = (page: number) =>
    `?page=${page}&pageSize=${CINEMA_PAGE_SIZE}`;

  return {
    listCinemas: (page) => request(pagination(page), cinemasListResponseSchema),
    defaultPrices: async (id, prices) =>
      (
        await request(
          cinemaPath(id) + '/default-prices',
          defaultPricesResponseSchema,
          prices ? 'PUT' : 'GET',
          prices,
        )
      ).data,
    getCinema: async (id) =>
      (await request(cinemaPath(id), cinemaResponseSchema)).data,
    saveCinema: async (input, id) =>
      (
        await request(
          id ? cinemaPath(id) : '',
          cinemaResponseSchema,
          id ? 'PATCH' : 'POST',
          input,
        )
      ).data,
    listRooms: (cinemaId, page) =>
      request(
        `${roomPath(cinemaId)}${pagination(page)}`,
        cinemaRoomsListResponseSchema,
      ),
    getRoom: async (cinemaId, id) =>
      (await request(roomPath(cinemaId, id), cinemaRoomResponseSchema)).data,
    saveRoom: async (cinemaId, input, id) =>
      (
        await request(
          roomPath(cinemaId, id),
          cinemaRoomResponseSchema,
          id ? 'PATCH' : 'POST',
          input,
        )
      ).data,
    saveSeats: async (cinemaId, id, input) =>
      (
        await request(
          roomPath(cinemaId, id) + '/seats',
          cinemaRoomSeatsResponseSchema,
          'PUT',
          input,
        )
      ).data,
    getSeats: async (cinemaId, id) =>
      (
        await request(
          `${roomPath(cinemaId, id)}/seats`,
          cinemaRoomSeatsResponseSchema,
        )
      ).data,
  };
}
