import { z } from "zod";
import { router, protectedProcedure } from "../trpc";
import { collectionService } from "~/services/collection.service";

export const collectionRouter = router({
  // Get all user's collections
  getUserCollections: protectedProcedure
    .input(
      z
        .object({
          sortBy: z.enum(["createdAt", "updatedAt", "title"]).optional(),
          order: z.enum(["asc", "desc"]).optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const collections = await collectionService.getUserCollections(
        ctx.user.id,
        input?.sortBy,
        input?.order,
      );
      return collections;
    }),

  getCollectionsAndItemsCount: protectedProcedure.query(async ({ ctx }) => {
    const counts = await collectionService.getCollectionsAndItemsCount(
      ctx.user.id,
    );
    return counts;
  }),

  // Get single collection with items
  get: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      return await collectionService.getCollection(input.id, ctx.user.id);
    }),

  // Create collection (root or sub-collection when parentId is provided)
  create: protectedProcedure
    .input(
      z.object({
        title: z.string().min(1),
        parentId: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return await collectionService.createCollection(
        ctx.user.id,
        input.title,
        input.parentId,
      );
    }),

  // List direct sub-collections of a root
  getSubCollections: protectedProcedure
    .input(z.object({ parentId: z.string() }))
    .query(async ({ ctx, input }) => {
      return await collectionService.getSubCollections(
        input.parentId,
        ctx.user.id,
      );
    }),

  // List all sub-collections across every collection the user can access
  getAllSubCollections: protectedProcedure.query(async ({ ctx }) => {
    return await collectionService.getAllSubCollections(ctx.user.id);
  }),

  // Move a sub-collection to a different root
  move: protectedProcedure
    .input(
      z.object({
        collectionId: z.string(),
        newParentId: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return await collectionService.moveCollection(
        input.collectionId,
        input.newParentId,
        ctx.user.id,
      );
    }),

  // Update collection
  update: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        title: z.string().min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return await collectionService.updateCollection(
        input.id,
        ctx.user.id,
        input.title,
      );
    }),

  // Delete collection
  delete: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        preserveItems: z.boolean().optional(),
        destinationCollectionId: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return await collectionService.deleteCollection(input.id, ctx.user.id, {
        preserveItems: input.preserveItems,
        destinationCollectionId: input.destinationCollectionId,
      });
    }),

  // Add item to collection
  addItem: protectedProcedure
    .input(
      z.object({
        collectionId: z.string(),
        itemId: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return await collectionService.addItemToCollection(
        input.collectionId,
        input.itemId,
        ctx.user.id,
      );
    }),

  // Remove item from collection
  removeItem: protectedProcedure
    .input(
      z.object({
        collectionId: z.string(),
        itemId: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return await collectionService.removeItemFromCollection(
        input.collectionId,
        input.itemId,
        ctx.user.id,
      );
    }),

  // Copy item to another collection
  copyItem: protectedProcedure
    .input(
      z.object({
        itemId: z.string(),
        fromCollectionId: z.string(),
        toCollectionId: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return await collectionService.copyItemToCollection(
        input.itemId,
        input.fromCollectionId,
        input.toCollectionId,
        ctx.user.id,
      );
    }),

  // Move item between collections
  moveItem: protectedProcedure
    .input(
      z.object({
        itemId: z.string(),
        fromCollectionId: z.string(),
        toCollectionId: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return await collectionService.moveItemBetweenCollections(
        input.itemId,
        input.fromCollectionId,
        input.toCollectionId,
        ctx.user.id,
      );
    }),

  // Consolidate a collection's tags into clean display groups using Groq
  refreshTagGroups: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return await collectionService.refreshTagGroups(input.id, ctx.user.id);
    }),
});
